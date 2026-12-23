import {
  Children,
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type SubmitEvent,
  type KeyboardEvent,
  isValidElement,
  type ReactNode,
} from "react";
import { Dialog } from "radix-ui";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowUpRightIcon,
  BotIcon,
  CheckIcon,
  CopyIcon,
  Maximize2Icon,
  Minimize2Icon,
  LogInIcon,
  PlusIcon,
  RefreshCcwIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  SquareIcon,
  TrendingUpIcon,
  XIcon,
} from "lucide-react";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { Marker, MarkerContent } from "@/components/ui/marker";
import {
  Message,
  MessageContent,
  MessageFooter,
} from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { useMediaQuery } from "@/hooks/use-media-query";
import { buildLoginRedirect } from "@/lib/auth-redirect";
import { BADGE, badgeClass } from "@/constants/taxonomy/palette";
import {
  streamChat,
  type ChatMessage,
  type ChatStage,
  type ChatStreamErrorCode,
} from "@/features/chat/chat-stream";
import { visibleContextCount } from "@/features/chat/context-overflow";
import { inlineBadge } from "@/features/chat/inline-badge";
import { drawSuggestions } from "@/features/chat/suggestions";
import {
  formatResearchTimestamp,
  type MarketResearchContext,
  type PageResearchContext,
  type TerminalResearchContext,
} from "@/features/chat/terminal-context";
import { refreshMarketContext } from "@/features/chat/market-context";
import { parseChartSpec } from "@/features/chat/chart-model";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { uiActions } from "@/store/slices/ui-slice";

type ChatError = "auth" | "input" | "empty" | ChatStreamErrorCode;

const SENSEI_ACCENT = cn(
  badgeClass(BADGE.accent),
  "contrast-more:text-foreground",
);

const TERMINAL_BADGE_CLASSNAME = cn(
  "rounded-md text-[10px] font-bold uppercase tracking-wider",
  SENSEI_ACCENT,
);

const SUGGESTION_STYLES = [
  {
    icon: TrendingUpIcon,
    accent:
      "text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20 group-hover:bg-emerald-500/20",
  },
  {
    icon: SlidersHorizontalIcon,
    accent:
      "text-amber-700 dark:text-amber-400 bg-amber-500/10 border-amber-500/20 group-hover:bg-amber-500/20",
  },
  {
    icon: ShieldCheckIcon,
    accent:
      "text-primary bg-primary/10 border-primary/20 group-hover:bg-primary/20",
  },
] as const;

const CHAT_KEYCAP_CLASSNAME =
  "rounded border border-border/80 bg-background/60 px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none text-muted-foreground";

const CHAT_GHOST_CONTROL_CLASSNAME =
  "rounded-md text-muted-foreground transition-colors duration-200 hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 motion-reduce:transition-none";

const CHAT_MARKDOWN_ALLOWED_ELEMENTS = [
  "p",
  "br",
  "strong",
  "em",
  "del",
  "code",
  "pre",
  "h1",
  "h2",
  "h3",
  "h4",
  "ul",
  "ol",
  "li",
  "blockquote",
  "hr",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "a",
] as const;

function markdownText(children: ReactNode): string {
  return Children.toArray(children)
    .map((child) => {
      if (typeof child === "string" || typeof child === "number") {
        return String(child);
      }
      return isValidElement<{ children?: ReactNode }>(child)
        ? markdownText(child.props.children)
        : "";
    })
    .join("");
}

const AssistantChart = lazy(() => import("./assistant-chart"));

function AssistantCodeBlock({
  children,
  terminalContext,
  marketContexts,
  streaming,
}: {
  children: ReactNode;
  terminalContext: TerminalResearchContext | null;
  marketContexts: MarketResearchContext[];
  streaming: boolean;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const code = Children.toArray(children).find(isValidElement);
  const props = code?.props as
    | { className?: string; children?: ReactNode }
    | undefined;
  const source = markdownText(props?.children ?? children).replace(/\n$/, "");
  const language = props?.className?.match(/language-([\w-]+)/)?.[1] ?? "";
  if (language === "chart") {
    const spec = parseChartSpec(source);
    const loading = (
      <div
        role="status"
        className="flex h-44 items-center justify-center text-xs text-muted-foreground sm:h-52"
      >
        {t("chat.chart_loading")}
      </div>
    );
    if (streaming && !spec) return loading;
    return (
      <Suspense fallback={loading}>
        <AssistantChart
          spec={spec}
          terminalContext={terminalContext}
          marketContexts={marketContexts}
        />
      </Suspense>
    );
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(source);
      setCopied(true);
      toast.success(t("chat.copied"));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t("chat.copy_failed"));
    }
  }

  return (
    <div className="max-w-full overflow-hidden rounded-lg border border-border/60 bg-background/70">
      <div className="flex min-h-11 items-center justify-between gap-2 border-b border-border/60 px-3">
        <span className="truncate text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          {language === "diagram"
            ? t("chat.diagram")
            : language || t("chat.code")}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={cn(
            "min-h-11 min-w-11 shrink-0 gap-1.5 px-2 text-xs",
            CHAT_GHOST_CONTROL_CLASSNAME,
          )}
          aria-label={t("chat.copy")}
          onClick={() => void copyCode()}
        >
          {copied ? (
            <CheckIcon className="size-3.5" aria-hidden="true" />
          ) : (
            <CopyIcon className="size-3.5" aria-hidden="true" />
          )}
          <span>{copied ? t("chat.copied") : t("chat.copy")}</span>
        </Button>
      </div>
      <pre className="max-w-full overflow-x-auto p-3 text-[0.9em] leading-relaxed">
        <code className="font-mono">{source}</code>
      </pre>
    </div>
  );
}

function createChatMarkdownComponents(
  terminalContext: TerminalResearchContext | null,
  marketContexts: MarketResearchContext[],
  streaming: boolean,
): Components {
  const symbols = new Set(
    [
      terminalContext?.symbol,
      ...marketContexts.map((context) => context.symbol),
    ]
      .filter(Boolean)
      .map((symbol) => symbol!.toUpperCase()),
  );
  const flatComponents: Components = {
    h1: ({ children }) => (
      <h1 className="text-sm font-semibold leading-snug text-foreground">
        {children}
      </h1>
    ),
    h2: ({ children }) => (
      <h2 className="text-sm font-semibold leading-snug text-foreground">
        {children}
      </h2>
    ),
    h3: ({ children }) => (
      <h3 className="text-sm font-semibold leading-snug text-foreground">
        {children}
      </h3>
    ),
    h4: ({ children }) => (
      <h4 className="text-xs font-semibold leading-snug text-foreground">
        {children}
      </h4>
    ),
    p: ({ children }) => <p className="leading-relaxed">{children}</p>,
    ul: ({ children }) => (
      <ul className="list-disc space-y-1.5 pl-5">{children}</ul>
    ),
    ol: ({ children, start }) => (
      <ol start={start} className="list-decimal space-y-1.5 pl-5">
        {children}
      </ol>
    ),
    li: ({ children }) => <li>{children}</li>,
    strong: ({ children }) => (
      <strong className="font-semibold">{children}</strong>
    ),
    em: ({ children }) => <em className="italic">{children}</em>,
    del: ({ children }) => (
      <del className="text-muted-foreground line-through">{children}</del>
    ),
    blockquote: ({ children }) => (
      <blockquote className="border-l-2 border-primary/50 pl-3 text-muted-foreground">
        {children}
      </blockquote>
    ),
    hr: () => <hr className="border-border" />,
    code: ({ children, className }) => {
      if (className) return <code className={className}>{children}</code>;
      const value = markdownText(children).trim();
      const badge = inlineBadge(value, symbols);
      if (badge) {
        const tone =
          badge.tone === "negative"
            ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
            : badge.tone === "warning"
              ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
              : badge.tone === "positive"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                : SENSEI_ACCENT;
        return (
          <Badge
            variant="outline"
            className={cn("mx-0.5 align-baseline font-mono text-[0.9em]", tone)}
          >
            {badge.label}
          </Badge>
        );
      }
      return (
        <code className="rounded bg-background/70 px-1 py-0.5 font-mono text-[0.9em]">
          {children}
        </code>
      );
    },
    pre: ({ children }) => (
      <AssistantCodeBlock
        terminalContext={terminalContext}
        marketContexts={marketContexts}
        streaming={streaming}
      >
        {children}
      </AssistantCodeBlock>
    ),
    td: ({ children, style }) => (
      <td
        style={style}
        className={cn(
          (style?.textAlign === "right" ||
            symbols.has(markdownText(children).trim().toUpperCase())) &&
            "whitespace-nowrap",
        )}
      >
        {children}
      </td>
    ),
    table: ({ children }) => (
      <div
        tabIndex={0}
        className="max-w-full overflow-x-auto rounded-lg border border-border focus-visible:outline-primary"
      >
        <table className="w-full border-collapse text-left text-[0.94em] leading-snug tabular-nums wrap-normal [&_td]:border-t [&_td]:border-border [&_td]:px-1.5 [&_td]:py-2 sm:[&_td]:px-3 [&_th]:bg-muted [&_th]:px-1.5 [&_th]:py-2 sm:[&_th]:px-3 [&_th]:font-semibold [&_th]:text-muted-foreground">
          {children}
        </table>
      </div>
    ),
    a: ({ children, href, title }) => (
      <a
        href={href}
        title={title}
        target="_blank"
        rel="noopener noreferrer"
        className="wrap-break-word text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {children}
      </a>
    ),
  };
  return flatComponents;
}

export const AssistantMarkdown = memo(function AssistantMarkdown({
  content,
  terminalContext,
  marketContexts,
  streaming,
}: {
  content: string;
  terminalContext: TerminalResearchContext | null;
  marketContexts: MarketResearchContext[];
  streaming: boolean;
}) {
  const components = useMemo(
    () =>
      createChatMarkdownComponents(terminalContext, marketContexts, streaming),
    [terminalContext, marketContexts, streaming],
  );
  return (
    <ReactMarkdown
      skipHtml
      remarkPlugins={[remarkGfm]}
      allowedElements={CHAT_MARKDOWN_ALLOWED_ELEMENTS}
      components={components}
    >
      {content}
    </ReactMarkdown>
  );
});

function ThinkingStatus({
  textLength,
  stage,
}: {
  textLength: number;
  stage: ChatStage | "request" | "writing";
}) {
  const { t } = useTranslation();
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [pausedAt, setPausedAt] = useState(0);
  const [step, setStep] = useState(0);
  const waiting = textLength === pausedAt;
  const generic =
    stage === "request" || stage === "answer" || stage === "writing";

  // Follow the words actually on screen, even when a whole paragraph arrived at once.
  useEffect(() => {
    if (!textLength) return;
    const timer = setTimeout(() => {
      setStep(0);
      setPausedAt(textLength);
    }, 600);
    return () => clearTimeout(timer);
  }, [textLength]);

  useEffect(() => {
    if (!waiting || !generic || reducedMotion) return;
    const timer = setInterval(() => setStep((value) => (value + 1) % 3), 3_000);
    return () => clearInterval(timer);
  }, [waiting, generic, reducedMotion]);

  if (!waiting) return null;
  const labels = [
    stage === "writing" ? "stage.writing" : "thinking",
    "thinking_1",
    "thinking_2",
  ];
  const label = generic ? labels[reducedMotion ? 0 : step] : `stage.${stage}`;
  return (
    <MessageScrollerItem>
      <Marker aria-hidden="true" className="min-h-10 text-xs">
        <MarkerContent
          className={cn("text-xs font-medium", !reducedMotion && "shimmer")}
        >
          {t(`chat.${label}`)}
        </MarkerContent>
      </Marker>
    </MessageScrollerItem>
  );
}

function errorKind(error: unknown): ChatError {
  if (typeof error === "object" && error !== null && "code" in error) {
    if (
      error.code === "rate" ||
      error.code === "unavailable" ||
      error.code === "incomplete"
    )
      return error.code;
  }
  const status =
    typeof error === "object" && error !== null && "status" in error
      ? Number(error.status)
      : 0;
  if (status === 401) return "auth";
  if (status === 400 || status === 413 || status === 415) return "input";
  if (status === 429) return "rate";
  return "unavailable";
}

function Sources({ message }: { message: ChatMessage }) {
  const { t } = useTranslation();
  if (!message.sources?.length) return null;
  return (
    <details className="mt-3 text-xs text-muted-foreground">
      <summary className="w-fit cursor-pointer rounded py-1 hover:text-foreground focus-visible:outline-primary">
        {t("chat.sources")} ({message.sources.length})
      </summary>
      <ul className="mt-1 space-y-1 border-l border-border pl-3">
        {message.sources.map((item, index) => (
          <li key={index}>
            {t(`chat.source.${item.kind}`)} · {item.label}
            {item.timestamp
              ? " · " + formatResearchTimestamp(item.timestamp)
              : ""}
            {item.stale && <strong> · {t("chat.stale_data")}</strong>}
          </li>
        ))}
      </ul>
    </details>
  );
}

type ContextBadgeItem = {
  key: string;
  label: string;
  timestamp: string;
  remove: () => void;
};

function ContextChip({
  item,
  primary = false,
  disabled = false,
}: {
  item: ContextBadgeItem;
  primary?: boolean;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <span
      title={item.timestamp}
      className={cn(
        "relative inline-flex min-h-11 min-w-0 items-center sm:min-h-5",
        primary ? "shrink" : "shrink-0",
      )}
    >
      <Badge
        variant="outline"
        className={cn(
          TERMINAL_BADGE_CLASSNAME,
          "relative h-auto min-h-5 w-fit min-w-0 max-w-full justify-start overflow-visible pr-11 sm:pr-5",
          primary ? "whitespace-normal" : "whitespace-nowrap",
        )}
      >
        <span className={primary ? "min-w-0 wrap-anywhere" : undefined}>
          {item.label}
        </span>
        <XIcon
          className="pointer-events-none absolute right-4 top-1/2 size-3 -translate-y-1/2 sm:right-1"
          aria-hidden="true"
        />
      </Badge>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        disabled={disabled}
        className="absolute right-0 top-1/2 size-11 -translate-y-1/2 p-0 hover:bg-transparent focus-visible:ring-2 focus-visible:ring-ring/50 sm:size-5"
        aria-label={`${t("chat.clear_context")}: ${item.label}`}
        onClick={item.remove}
      />
    </span>
  );
}

function ContextBadges({
  items,
  disabled,
}: {
  items: ContextBadgeItem[];
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(1);
  const measurementKey = items
    .map((item) => `${item.key}:${item.label}`)
    .join("|");
  useEffect(() => {
    const container = containerRef.current;
    const measure = measureRef.current;
    const more = moreRef.current;
    if (!container || !measure || !more) return;
    const observer = new ResizeObserver(() => {
      const widths = Array.from(
        measure.children,
        (badge) => badge.getBoundingClientRect().width,
      );
      setVisible(
        visibleContextCount(
          container.clientWidth,
          widths,
          more.getBoundingClientRect().width,
        ),
      );
    });
    observer.observe(container);
    observer.observe(measure);
    observer.observe(more);
    return () => observer.disconnect();
  }, [measurementKey]);
  const hidden = items.slice(visible);
  return (
    <div
      ref={containerRef}
      className="relative flex w-full min-w-0 items-start gap-2"
      aria-label={t("chat.context_label")}
    >
      <div
        aria-hidden="true"
        inert
        className="pointer-events-none absolute inset-0 overflow-hidden invisible"
      >
        <div className="flex w-max items-center gap-2">
          <div ref={measureRef} className="flex w-max gap-2">
            {items.map((item) => (
              <ContextChip key={item.key} item={item} />
            ))}
          </div>
          <span
            ref={moreRef}
            className="inline-flex h-11 min-h-11 min-w-11 w-fit shrink-0 items-center justify-center sm:h-5 sm:min-h-5 sm:min-w-5"
          >
            <Badge
              variant="outline"
              className={cn(
                TERMINAL_BADGE_CLASSNAME,
                "pointer-events-none tabular-nums",
              )}
            >
              +{items.length}
            </Badge>
          </span>
        </div>
      </div>
      {items.slice(0, visible).map((item, index) => (
        <ContextChip
          key={item.key}
          item={item}
          primary={index === 0}
          disabled={disabled}
        />
      ))}
      {hidden.length > 0 ? (
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="h-11 min-h-11 min-w-11 w-fit p-0 hover:bg-transparent focus-visible:ring-2 focus-visible:ring-ring/50 sm:h-5 sm:min-h-5 sm:min-w-5"
              aria-label={t("chat.more_contexts", { count: hidden.length })}
            >
              <Badge
                variant="outline"
                className={cn(
                  TERMINAL_BADGE_CLASSNAME,
                  "pointer-events-none tabular-nums",
                )}
              >
                +{hidden.length}
              </Badge>
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            sideOffset={8}
            aria-label={t("chat.context_label")}
            className="w-72 max-w-[calc(100vw-2rem)]"
          >
            <p className="px-1 text-xs font-medium text-muted-foreground">
              {t("chat.context_label")}
            </p>
            <div className="flex max-h-64 flex-col gap-2 overflow-y-auto">
              {hidden.map((item) => (
                <ContextChip
                  key={item.key}
                  item={item}
                  primary
                  disabled={disabled}
                />
              ))}
            </div>
          </PopoverContent>
        </Popover>
      ) : null}
    </div>
  );
}

type PanelControls = {
  floating: boolean;
  toggleSize?: () => void;
};

function ChatSession({
  promptKeys,
  refreshSuggestions,
  panel,
  accessToken,
  terminalContext,
  pageContext,
}: {
  promptKeys: string[];
  refreshSuggestions: (previous: string[]) => void;
  panel: PanelControls;
  accessToken: string;
  terminalContext: TerminalResearchContext | null;
  pageContext: PageResearchContext | null;
}) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<ChatStage | "request">("request");
  const [error, setError] = useState<ChatError | null>(null);
  const [failedUserId, setFailedUserId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [hiddenContextKeys, setHiddenContextKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastStarters = useRef(promptKeys);

  // Reopening a conversation with messages doesn't show the prepared suggestions.
  useEffect(() => {
    if (!messages.length && !error) lastStarters.current = promptKeys;
  }, [messages.length, error, promptKeys]);

  useEffect(() => () => abortRef.current?.abort(), []);

  async function requestAssistant(history: ChatMessage[]) {
    const controller = new AbortController();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const assistantId = crypto.randomUUID();
    const userTurn = history.findLast((message) => message.role === "user");
    const failedId = userTurn?.id;
    let receivedText = false;

    abortRef.current = controller;
    setBusy(true);
    setStage("request");
    setError(null);
    setFailedUserId(null);

    try {
      const requestHistory = history.map((message) =>
        message.id === userTurn?.id
          ? {
              ...message,
              marketContexts: (message.marketContexts ?? [])
                .filter(
                  (context) =>
                    !hiddenContextKeys.has(`market:${context.symbol}`),
                )
                .map(refreshMarketContext),
            }
          : message,
      );
      const requestTurn = requestHistory.findLast(
        (message) => message.role === "user",
      );
      setMessages([
        ...requestHistory,
        {
          id: assistantId,
          role: "assistant",
          content: "",
          terminalContext: requestTurn?.terminalContext ?? null,
          pageContext: requestTurn?.pageContext ?? null,
          marketContexts: requestTurn?.marketContexts ?? [],
        },
      ]);
      await streamChat(
        requestHistory,
        accessToken,
        (text) => {
          if (abortRef.current !== controller || controller.signal.aborted)
            return;
          if (text.trim()) receivedText = true;
          setMessages((current) =>
            current.map((message) =>
              message.id === assistantId
                ? { ...message, content: message.content + text }
                : message,
            ),
          );
        },
        controller.signal,
        (marketContexts) => {
          if (abortRef.current !== controller || controller.signal.aborted)
            return;
          setMessages((current) =>
            current.map((message) =>
              message.id === requestTurn?.id || message.id === assistantId
                ? { ...message, marketContexts }
                : message,
            ),
          );
        },
        (update) => {
          if (abortRef.current !== controller || controller.signal.aborted)
            return;
          if ("stage" in update) setStage(update.stage);
          else
            setMessages((current) =>
              current.map((message) =>
                message.id === assistantId
                  ? { ...message, sources: update.sources }
                  : message,
              ),
            );
        },
        () => !reducedMotion.matches && !document.hidden,
      );
    } catch (requestError) {
      if (abortRef.current !== controller || controller.signal.aborted) return;
      setMessages((current) =>
        current
          .filter(
            (message) => message.id !== assistantId || message.content.trim(),
          )
          .map((message) =>
            message.id === assistantId
              ? { ...message, interrupted: "incomplete" }
              : message,
          ),
      );
      const kind = errorKind(requestError);
      setError(kind === "incomplete" && !receivedText ? "empty" : kind);
      setFailedUserId(failedId ?? null);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setBusy(false);
      }
    }
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || busy) return;

    const history = [
      ...messages,
      {
        id: crypto.randomUUID(),
        role: "user" as const,
        content,
        terminalContext: sessionContext,
        pageContext,
        marketContexts: sessionMarketContexts,
      },
    ];
    setDraft("");
    setHiddenContextKeys(new Set());
    void requestAssistant(history);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  function stop() {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setMessages((current) =>
      current.map((message, index) =>
        index === current.length - 1 && message.role === "assistant"
          ? { ...message, interrupted: "stopped" }
          : message,
      ),
    );
  }

  function newChat() {
    stop();
    refreshSuggestions(lastStarters.current);
    setMessages([]);
    setDraft("");
    setError(null);
    setFailedUserId(null);
    setCopiedId(null);
    setHiddenContextKeys(new Set());
    dispatch(uiActions.setResearchContext(null));
    inputRef.current?.focus();
  }

  function retryFrom(index: number) {
    if (busy) return;
    let userIndex = index;
    while (userIndex >= 0 && messages[userIndex].role !== "user") {
      userIndex -= 1;
    }
    if (userIndex >= 0) {
      void requestAssistant(messages.slice(0, userIndex + 1));
    }
  }

  async function copyResponse(messageId: string, content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(messageId);
      toast.success(t("chat.copied"));
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      toast.error(t("chat.copy_failed"));
    }
  }

  function applyPromptTemplate(text: string) {
    setDraft(text);
    inputRef.current?.focus();
  }

  function clearContext(kind: "terminal" | "market", symbol?: string) {
    if (kind === "terminal") dispatch(uiActions.setResearchContext(null));
    else
      setHiddenContextKeys((current) =>
        new Set(current).add(`market:${symbol}`),
      );
  }

  const latestUserMessage = messages.findLast(
    (message) => message.role === "user",
  );
  const sessionContext = terminalContext;
  const sessionMarketContexts = (
    latestUserMessage?.marketContexts ?? []
  ).filter(
    (context) =>
      context.symbol !== sessionContext?.symbol &&
      !hiddenContextKeys.has(`market:${context.symbol}`),
  );
  const symbol = terminalContext?.symbol.replace(/\.JK$|-USD$/, "");
  const promptTemplates = promptKeys.map((key, index) => ({
    ...SUGGESTION_STYLES[index],
    key,
    text: t(`chat.prompts.${key}`, { symbol }),
  }));

  const showSuggestions = !messages.length && !error;
  const streamingMessage = busy ? messages.at(-1) : undefined;
  const progressStage =
    streamingMessage?.content && (stage === "answer" || stage === "request")
      ? "writing"
      : stage;
  const failedIndex = failedUserId
    ? messages.findIndex((message) => message.id === failedUserId)
    : -1;
  const signalLabel = (status?: string) =>
    status ? t(`chat.status.${status}`, { defaultValue: status }) : "";
  const contextSummary = sessionContext
    ? [
        sessionContext.symbol,
        sessionContext.kind === "trade"
          ? sessionContext.position?.status
          : signalLabel(sessionContext.signalStatus),
        sessionContext.timeframe,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  const contextTimestamp = sessionContext
    ? formatResearchTimestamp(
        sessionContext.quoteTime ?? sessionContext.capturedAt,
      )
    : "";
  const contextItems: ContextBadgeItem[] = [
    ...(sessionContext
      ? [
          {
            key: "terminal",
            label: contextSummary,
            timestamp: contextTimestamp,
            remove: () => clearContext("terminal"),
          },
        ]
      : []),
    ...sessionMarketContexts.map((context) => ({
      key: `market:${context.symbol}`,
      timestamp: formatResearchTimestamp(
        context.quoteTime ?? context.capturedAt,
      ),
      label: [
        context.symbol,
        signalLabel(context.signalStatus),
        context.timeframe,
      ]
        .filter(Boolean)
        .join(" · "),
      remove: () => clearContext("market", context.symbol),
    })),
  ];

  return (
    <SenseiPanel {...panel}>
      {messages.length > 0 || contextItems.length > 0 ? (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border/40 bg-muted/15 px-3 py-1.5 md:px-4 md:py-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <span
              className={cn(
                "text-xs font-medium text-muted-foreground",
                contextItems.length && "sr-only",
              )}
            >
              {t("chat.messages_label")}
            </span>
            {contextItems.length > 0 ? (
              <ContextBadges items={contextItems} disabled={busy} />
            ) : null}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={cn(
              "min-h-11 shrink-0 gap-1.5 px-2 text-xs sm:min-h-8",
              CHAT_GHOST_CONTROL_CLASSNAME,
            )}
            disabled={busy}
            onClick={newChat}
          >
            <PlusIcon data-icon="inline-start" aria-hidden="true" />
            {t("chat.new_chat")}
          </Button>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-hidden">
        <span role="status" aria-atomic="true" className="sr-only">
          {busy ? t(`chat.stage.${progressStage}`) : null}
        </span>
        <MessageScrollerProvider
          autoScroll={!showSuggestions}
          defaultScrollPosition={showSuggestions ? "start" : "last-anchor"}
          scrollPreviousItemPeek={0}
        >
          <MessageScroller>
            <MessageScrollerViewport aria-label={t("chat.messages_label")}>
              <MessageScrollerContent
                className={cn(
                  "mx-auto w-full max-w-3xl gap-5 px-4 sm:px-6",
                  showSuggestions ? "py-2" : "py-5",
                  showSuggestions &&
                    !contextItems.length &&
                    "md:[@media(min-height:40rem)]:pt-9",
                )}
                role="log"
                aria-busy={busy}
                aria-live="polite"
                aria-relevant="additions text"
              >
                {showSuggestions ? (
                  <MessageScrollerItem className="my-auto">
                    <Empty className="min-h-0 px-1 py-0">
                      <EmptyHeader className="w-full items-start space-y-1.5">
                        <div className="w-full space-y-1 text-left">
                          <EmptyTitle className="text-left text-base font-bold tracking-tight leading-snug text-foreground sm:text-lg">
                            {t("chat.empty_title")}
                          </EmptyTitle>
                          <EmptyDescription className="max-w-72 text-left text-xs leading-relaxed text-muted-foreground group-data-short/card:sr-only sm:max-w-85">
                            {t("chat.empty_description")}
                          </EmptyDescription>
                        </div>
                      </EmptyHeader>
                      <EmptyContent className="mt-2.5 items-stretch gap-1.5 md:mt-3 md:gap-2 md:px-1">
                        {promptTemplates.map((template) => (
                          <Button
                            key={template.key}
                            type="button"
                            variant="ghost"
                            onClick={() => applyPromptTemplate(template.text)}
                            className="group h-auto min-h-12 w-full cursor-pointer justify-start gap-2.5 rounded-lg border-border bg-card bg-clip-border px-3 py-2 text-left text-xs text-foreground/90 whitespace-normal ring-1 ring-foreground/10 transition-colors duration-200 hover:border-primary hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none md:gap-3 md:rounded-xl md:px-4 md:py-4"
                          >
                            <span
                              className={cn(
                                "flex size-7 shrink-0 items-center justify-center rounded-lg border transition-colors motion-reduce:transition-none md:size-7.5",
                                template.accent,
                              )}
                            >
                              <template.icon
                                className="size-3.5"
                                aria-hidden="true"
                              />
                            </span>
                            <span className="min-w-0 flex-1 leading-tight text-pretty">
                              {template.text}
                            </span>
                            <ArrowUpRightIcon
                              className="size-3.5 text-muted-foreground/40 transition-colors group-hover:text-primary motion-reduce:transition-none md:size-4"
                              aria-hidden="true"
                            />
                          </Button>
                        ))}
                      </EmptyContent>
                    </Empty>
                  </MessageScrollerItem>
                ) : null}

                {messages.map((message, index) =>
                  message.content || message.interrupted ? (
                    <MessageScrollerItem
                      key={message.id}
                      messageId={message.id}
                      scrollAnchor={message === latestUserMessage}
                    >
                      <Message
                        align={message.role === "user" ? "end" : "start"}
                        className="gap-2.5"
                      >
                        <MessageContent
                          className={
                            message.role === "assistant"
                              ? "w-full gap-0"
                              : "w-fit max-w-[92%] sm:max-w-[80%]"
                          }
                        >
                          {message.role === "assistant" ? (
                            <div className="w-full min-w-0 space-y-3 wrap-anywhere text-sm leading-relaxed sm:text-[15px]">
                              <AssistantMarkdown
                                content={message.content}
                                streaming={message === streamingMessage}
                                terminalContext={
                                  message.terminalContext ?? null
                                }
                                marketContexts={message.marketContexts ?? []}
                              />
                              {message !== streamingMessage && (
                                <Sources message={message} />
                              )}
                              {message.interrupted &&
                              !(error === "incomplete" && index === messages.length - 1) && (
                                <p className="text-xs font-medium text-muted-foreground">
                                  {t(`chat.${message.interrupted}`)}
                                </p>
                              )}
                            </div>
                          ) : (
                            <Bubble
                              align="end"
                              variant="default"
                              className="max-w-full"
                            >
                              <BubbleContent className="rounded-2xl bg-muted px-4 py-2.5 text-sm leading-relaxed text-foreground">
                                <span className="whitespace-pre-wrap wrap-break-word">
                                  {message.content}
                                </span>
                              </BubbleContent>
                            </Bubble>
                          )}
                          {message.role === "assistant" &&
                          message !== streamingMessage ? (
                            <MessageFooter className="gap-1 px-0 pt-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                className={cn(
                                  "size-11 sm:size-8",
                                  CHAT_GHOST_CONTROL_CLASSNAME,
                                )}
                                disabled={!message.content}
                                aria-label={t("chat.copy")}
                                title={t("chat.copy")}
                                onClick={() =>
                                  void copyResponse(message.id, message.content)
                                }
                              >
                                {copiedId === message.id ? (
                                  <CheckIcon
                                    className="size-3.5 text-emerald-800 dark:text-emerald-300"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <CopyIcon
                                    className="size-3.5"
                                    aria-hidden="true"
                                  />
                                )}
                              </Button>
                              {index === messages.length - 1 && !error ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  className={cn(
                                    "size-11 sm:size-8",
                                    CHAT_GHOST_CONTROL_CLASSNAME,
                                  )}
                                  aria-label={t("chat.retry")}
                                  title={t("chat.retry")}
                                  onClick={() => retryFrom(index)}
                                >
                                  <RefreshCcwIcon
                                    className="size-3.5"
                                    aria-hidden="true"
                                  />
                                </Button>
                              ) : null}
                            </MessageFooter>
                          ) : null}
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                  ) : null,
                )}

                {streamingMessage && (
                  <ThinkingStatus
                    key={streamingMessage.id}
                    textLength={streamingMessage.content.trimEnd().length}
                    stage={progressStage}
                  />
                )}

                {error ? (
                  <MessageScrollerItem>
                    <Message>
                      <MessageContent>
                        <div className="flex min-w-0 items-end gap-1.5">
                          <Bubble variant="destructive" role="alert">
                            <BubbleContent className="px-3.5 py-2.5 text-xs leading-relaxed sm:text-sm">
                              {t(`chat.errors.${error}`)}
                            </BubbleContent>
                          </Bubble>
                          {failedIndex >= 0 ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              className="size-11 shrink-0 rounded-md text-destructive transition-colors duration-200 hover:bg-destructive/10 hover:text-destructive focus-visible:ring-2 focus-visible:ring-destructive/40 motion-reduce:transition-none sm:size-8"
                              aria-label={t("chat.retry")}
                              title={t("chat.retry")}
                              onClick={() => retryFrom(failedIndex)}
                            >
                              <RefreshCcwIcon
                                className="size-3.5"
                                aria-hidden="true"
                              />
                            </Button>
                          ) : null}
                        </div>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                ) : null}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            {messages.length > 0 && (
              <MessageScrollerButton
                className="size-11 rounded-full border border-border/80 bg-background/90 text-foreground shadow-md backdrop-blur-xs transition-colors duration-200 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 motion-reduce:transition-none sm:size-8"
                aria-label={t("chat.scroll_latest")}
              >
                <ArrowDownIcon aria-hidden="true" />
              </MessageScrollerButton>
            )}
          </MessageScroller>
        </MessageScrollerProvider>
      </div>

      <form
        className="w-full shrink-0 border-t border-border bg-card px-3 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:px-4 md:pt-3"
        onSubmit={handleSubmit}
      >
        <FieldGroup className="mx-auto max-w-3xl gap-1.5">
          <Field>
            <FieldLabel htmlFor="research-copilot-input" className="sr-only">
              {t("chat.input_label")}
            </FieldLabel>
            <InputGroup className="rounded-xl border border-border bg-card shadow-xs transition-colors duration-200 focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-primary/20 has-disabled:bg-input/25 has-disabled:opacity-100 motion-reduce:transition-none dark:has-disabled:bg-input/40">
              <InputGroupTextarea
                ref={inputRef}
                id="research-copilot-input"
                rows={1}
                maxLength={2_000}
                className="max-h-[min(8rem,22dvh)] min-h-10 overflow-y-auto px-3 py-2 text-base leading-relaxed placeholder:text-foreground/65 md:px-3.5 md:text-sm dark:placeholder:text-muted-foreground"
                placeholder={t("chat.placeholder")}
                aria-describedby="research-copilot-hint"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={handleKeyDown}
              />
              <InputGroupAddon
                align="block-end"
                className="flex w-full items-center justify-between border-t border-border px-2.5 py-1 md:px-3 md:py-1.5"
              >
                <InputGroupText
                  id="research-copilot-hint"
                  aria-label={t("chat.composer_hint")}
                  className="sr-only flex min-w-0 flex-1 flex-wrap items-center gap-1 text-[11px] text-foreground/65 sm:not-sr-only sm:flex dark:text-muted-foreground"
                >
                  <kbd className={CHAT_KEYCAP_CLASSNAME}>Enter</kbd>
                  <span>{t("chat.composer_send")}</span>
                  <span aria-hidden="true">·</span>
                  <kbd className={CHAT_KEYCAP_CLASSNAME}>Shift + Enter</kbd>
                  <span>{t("chat.composer_newline")}</span>
                </InputGroupText>
                {busy ? (
                  <InputGroupButton
                    type="button"
                    size="icon-sm"
                    className="ml-auto flex size-11 items-center justify-center rounded-md bg-destructive/10 p-0 text-destructive transition-colors duration-200 hover:bg-destructive hover:text-destructive-foreground focus-visible:ring-2 focus-visible:ring-destructive/40 motion-reduce:transition-none"
                    aria-label={t("chat.stop")}
                    title={t("chat.stop")}
                    onClick={stop}
                  >
                    <SquareIcon className="size-3.5" aria-hidden="true" />
                  </InputGroupButton>
                ) : (
                  <InputGroupButton
                    type="submit"
                    variant="default"
                    size="icon-sm"
                    className="ml-auto flex size-11 items-center justify-center rounded-md bg-primary p-0 text-primary-foreground shadow-xs transition-colors duration-200 hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-20 motion-reduce:transition-none"
                    disabled={!draft.trim()}
                    aria-label={t("chat.send")}
                    title={t("chat.send")}
                  >
                    <ArrowUpIcon className="size-4" aria-hidden="true" />
                  </InputGroupButton>
                )}
              </InputGroupAddon>
            </InputGroup>
          </Field>
        </FieldGroup>
      </form>
    </SenseiPanel>
  );
}

export function ResearchCopilot() {
  const auth = useAuth();
  return <ResearchRoom key={auth.user?.id ?? "guest"} {...auth} />;
}

function SenseiIcon({ framed = false }: { framed?: boolean }) {
  const signedIn = useAppSelector((state) => Boolean(state.auth.user));
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center",
        framed
          ? cn("size-8 rounded-xl border shadow-inner md:size-9", SENSEI_ACCENT)
          : "size-4.5",
      )}
    >
      <BotIcon className={framed ? "size-4 md:size-4.5" : "size-4.5"} />
      <span
        className={cn(
          "absolute flex size-2",
          framed ? "-top-0.5 -right-0.5" : "-top-1 -right-1",
        )}
      >
        {signedIn && (
          <span className="absolute size-full rounded-full bg-emerald-400 opacity-75 motion-safe:animate-ping motion-safe:repeat-2" />
        )}
        <span
          className={cn(
            "relative size-2 rounded-full border border-card",
            signedIn ? "bg-emerald-500" : "bg-muted-foreground",
          )}
        />
      </span>
    </span>
  );
}

function SenseiBrand() {
  const { t } = useTranslation();
  return (
    <>
      <span className="min-w-0 truncate font-bold uppercase tracking-tight text-foreground transition-colors motion-reduce:transition-none dark:group-hover/launcher:text-white dark:group-data-[state=open]/launcher:text-white">
        RabaLaba
      </span>
      <Badge variant="outline" className={TERMINAL_BADGE_CLASSNAME}>
        {t("chat.sensei")}
      </Badge>
    </>
  );
}

function ResearchRoom({ session, user, ready }: ReturnType<typeof useAuth>) {
  const { t } = useTranslation();
  const location = useLocation();
  const dispatch = useAppDispatch();
  const activeResearchContext = useAppSelector(
    (state) => state.ui.activeResearchContext,
  );
  const activePageContext = useAppSelector(
    (state) => state.ui.activePageContext,
  );
  const researchCopilotRequestId = useAppSelector(
    (state) => state.ui.researchCopilotRequestId,
  );
  const [manualOpen, setManualOpen] = useState(false);
  const [dismissedRequestId, setDismissedRequestId] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const canFloat = useMediaQuery("(min-width: 48rem) and (min-height: 28rem)");
  const panel = {
    floating: canFloat && !expanded,
    toggleSize: canFloat ? () => setExpanded(!expanded) : undefined,
  };
  const open = manualOpen || researchCopilotRequestId > dismissedRequestId;
  const shortcutHint = t("chat.shortcut_hint");
  const loginPath = buildLoginRedirect(
    location.pathname,
    location.search,
    location.hash,
  );
  const currentPage = location.pathname.startsWith("/calendar")
    ? "calendar"
    : location.pathname.startsWith("/calculator")
      ? "calculator"
      : location.pathname.startsWith("/learn")
        ? "learn"
        : null;
  const pageContext =
    activePageContext?.kind === currentPage ? activePageContext : null;
  const [suggestions, setSuggestions] = useState(() => drawSuggestions());
  const [closingKeys, setClosingKeys] = useState<string[]>([]);
  const promptKeys =
    suggestions[activeResearchContext?.kind ?? pageContext?.kind ?? "general"];
  const refreshSuggestions = useCallback((previous: string[]) => {
    setSuggestions(drawSuggestions(previous));
  }, []);

  useEffect(() => {
    if (ready && !user) dispatch(uiActions.clearResearchContext());
  }, [dispatch, ready, user]);

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      setManualOpen(nextOpen);
      if (!nextOpen) {
        // Keep the visible cards still during exit while preparing the next open.
        setClosingKeys(promptKeys);
        refreshSuggestions(promptKeys);
        setExpanded(false);
        setDismissedRequestId(researchCopilotRequestId);
      }
    },
    [promptKeys, refreshSuggestions, researchCopilotRequestId],
  );

  useEffect(() => {
    const handleShortcut = (event: globalThis.KeyboardEvent) => {
      const target = event.target;
      const isEditable =
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

      if (
        event.code !== "Slash" ||
        !event.shiftKey ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.repeat ||
        isEditable ||
        (!open && document.querySelector('[role="dialog"][data-state="open"]'))
      ) {
        return;
      }

      event.preventDefault();
      handleOpenChange(!open);
    };

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [handleOpenChange, open]);

  return (
    <Dialog.Root
      open={open}
      onOpenChange={handleOpenChange}
      modal={!panel.floating}
    >
      <Dialog.Trigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="lg"
          className="group/launcher fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-40 mx-auto h-11 min-w-0 w-fit max-w-[calc(100vw-2rem)] cursor-pointer justify-start gap-2 rounded-xl border border-border bg-card/45 px-3 py-0 text-card-foreground ring-1 ring-foreground/10 backdrop-blur-xs transition-colors duration-200 hover:bg-card/60 data-[state=open]:bg-card/60 focus-visible:ring-2 focus-visible:ring-ring/50 motion-reduce:transition-none md:bottom-6 md:h-9 md:min-w-90 md:px-3.5"
          aria-label={t("chat.open")}
          title={t("chat.open") + " · " + shortcutHint}
          aria-keyshortcuts="Shift+/"
        >
          <SenseiIcon />
          <span className="flex min-w-0 flex-1 items-center gap-1.5 text-xs">
            <SenseiBrand />
          </span>
          <kbd
            className={cn(
              "hidden shrink-0 md:ml-auto md:inline-flex",
              CHAT_KEYCAP_CLASSNAME,
            )}
          >
            {shortcutHint}
          </kbd>
        </Button>
      </Dialog.Trigger>
      {ready && session && user ? (
        <ChatSession
          promptKeys={open ? promptKeys : closingKeys}
          refreshSuggestions={refreshSuggestions}
          panel={panel}
          accessToken={session.access_token}
          terminalContext={activeResearchContext}
          pageContext={pageContext}
        />
      ) : (
        <SenseiPanel {...panel}>
          {!ready ? (
            <div className="m-auto">
              <Spinner aria-label={t("chat.loading")} />
            </div>
          ) : (
            <Empty className="h-full">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BotIcon aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>{t("chat.login_title")}</EmptyTitle>
                <EmptyDescription>
                  {t("chat.login_description")}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button asChild size="lg">
                  <Link to={loginPath}>
                    <LogInIcon data-icon="inline-start" />
                    {t("common.actions.login")}
                  </Link>
                </Button>
              </EmptyContent>
            </Empty>
          )}
        </SenseiPanel>
      )}
    </Dialog.Root>
  );
}

// The visual viewport shrinks on mobile keyboards even when 100dvh does not.
function followKeyboard(panel: HTMLDivElement | null) {
  const viewport = window.visualViewport;
  if (!panel || !viewport) return;
  const update = () => {
    const covered = Math.max(
      0,
      window.innerHeight - viewport.height - viewport.offsetTop,
    );
    panel.style.setProperty("--chat-height", viewport.height + "px");
    panel.style.setProperty("--chat-top", viewport.offsetTop + "px");
    panel.style.setProperty("--chat-covered", covered + "px");
    panel.toggleAttribute("data-short", viewport.height < 440);
  };
  update();
  viewport.addEventListener("resize", update);
  viewport.addEventListener("scroll", update);
  return () => {
    viewport.removeEventListener("resize", update);
    viewport.removeEventListener("scroll", update);
  };
}

function SenseiPanel({
  floating,
  toggleSize,
  children,
}: PanelControls & { children: ReactNode }) {
  const { t } = useTranslation();
  const expandLabel = t(floating ? "chat.expand" : "chat.collapse");
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50" />
      <Dialog.Content
        asChild
        ref={followKeyboard}
        onFocusOutside={(event) => event.preventDefault()}
        onOpenAutoFocus={(event) => {
          const input = document.getElementById("research-copilot-input");
          if (input instanceof HTMLTextAreaElement) {
            event.preventDefault();
            input.focus({ preventScroll: true });
          }
        }}
        onCloseAutoFocus={(event) => {
          // Radix replaces the dialog on a mode switch. Only return focus on a real close.
          if (
            event.target instanceof HTMLElement &&
            document.getElementById(event.target.id)
          ) {
            event.preventDefault();
          }
        }}
      >
        <Card
          className={cn(
            "fixed inset-x-0 z-50 mx-auto min-h-0 gap-0 overflow-hidden py-0 outline-none",
            // 24px bottom inset + 36px launcher + 12px gap.
            floating
              ? [
                  "bottom-18 -translate-y-(--chat-covered,0px) h-140 max-h-[calc(var(--chat-height,100dvh)-5.25rem)] w-170 max-w-[calc(100vw-3rem)] border border-border shadow-2xl",
                  "origin-bottom transition-none duration-200 ease-out motion-safe:data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-open:slide-in-from-bottom-2",
                  "data-closed:pointer-events-none motion-safe:data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-closed:slide-out-to-bottom-2",
                ]
              : "top-(--chat-top,0px) h-(--chat-height,100dvh) w-full rounded-none pt-[env(safe-area-inset-top)] ring-0",
          )}
        >
          <CardHeader className="shrink-0 border-b border-border bg-card px-3 py-2.5 md:px-5 md:py-3.5">
            <div className="flex min-w-0 items-center gap-2.5 md:gap-3">
              <SenseiIcon framed />
              <div className="min-w-0 flex-1">
                <Dialog.Title className="flex items-center gap-1.5 font-heading text-base leading-snug">
                  <SenseiBrand />
                </Dialog.Title>
                <Dialog.Description asChild>
                  <CardDescription className="mt-0.5 text-xs leading-relaxed group-data-short/card:sr-only">
                    {t("chat.description")}
                  </CardDescription>
                </Dialog.Description>
              </div>
              {toggleSize && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={cn(
                    "size-11 md:size-8",
                    CHAT_GHOST_CONTROL_CLASSNAME,
                  )}
                  aria-label={expandLabel}
                  title={expandLabel}
                  onClick={toggleSize}
                >
                  {floating ? (
                    <Maximize2Icon className="size-4" aria-hidden="true" />
                  ) : (
                    <Minimize2Icon className="size-4" aria-hidden="true" />
                  )}
                </Button>
              )}
              <Dialog.Close asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={cn(
                    "size-11 md:size-8",
                    CHAT_GHOST_CONTROL_CLASSNAME,
                  )}
                  aria-label={t("chat.close")}
                  title={t("chat.close")}
                >
                  <XIcon className="size-4" aria-hidden="true" />
                </Button>
              </Dialog.Close>
            </div>
          </CardHeader>
          {children}
        </Card>
      </Dialog.Content>
    </Dialog.Portal>
  );
}

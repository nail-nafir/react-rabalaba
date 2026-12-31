import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Check,
  MessageSquarePlus,
  RefreshCw,
  SendHorizontal,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DISCORD_INVITE_URL,
  LANDING_PRIMARY_CTA_CLASS,
  TERMINAL_RESET_BUTTON_CLASS,
} from "@/features/landing/constants/landing-data";
import { usePrefersReducedMotion } from "@/features/landing/hooks/use-reduced-motion";
import { cn } from "@/lib/utils";

interface FAQItem {
  q: string;
  a: string;
}

interface ChatTurn {
  id: number;
  questionIndex: number;
}

const TYPING_DELAY_MS = 240;

function DiscordIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

export function FaqChatSection() {
  const { t } = useTranslation();
  const reducedMotion = usePrefersReducedMotion();
  const typingTimerRef = useRef<number | null>(null);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const nextTurnIdRef = useRef(2);

  const [chatHistory, setChatHistory] = useState<ChatTurn[]>([
    { id: 1, questionIndex: 0 },
  ]);
  const [isTyping, setIsTyping] = useState(false);

  const faqQuestions = useMemo<FAQItem[]>(() => {
    const questions = t("faq.questions", { returnObjects: true });
    return Array.isArray(questions) ? (questions as FAQItem[]) : [];
  }, [t]);

  const faqChips = useMemo<string[]>(() => {
    const chips = t("landing.faq.chips", { returnObjects: true });
    return Array.isArray(chips) ? (chips as string[]) : [];
  }, [t]);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current !== null) {
        window.clearTimeout(typingTimerRef.current);
      }
    };
  }, []);

  // Auto-scroll chat thread cleanly to the latest turn whenever messages append or answer settles
  useEffect(() => {
    const el = threadRef.current;
    if (!el) return;
    const rafId = window.requestAnimationFrame(() => {
      el.scrollTo({
        top: el.scrollHeight,
        behavior: reducedMotion ? "auto" : "smooth",
      });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [chatHistory.length, isTyping, reducedMotion]);

  const count = faqQuestions.length;
  const activeTurn = chatHistory[chatHistory.length - 1];
  const activeIdx =
    count > 0 ? Math.min(activeTurn?.questionIndex ?? 0, count - 1) : 0;

  const askedIndices = useMemo(() => {
    return new Set(chatHistory.map((turn) => turn.questionIndex));
  }, [chatHistory]);

  const handleAskQuestion = (questionIndex: number) => {
    if (typingTimerRef.current !== null) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }

    const nextId = nextTurnIdRef.current++;
    setChatHistory((prev) => [...prev, { id: nextId, questionIndex }]);

    if (reducedMotion) {
      setIsTyping(false);
      return;
    }

    setIsTyping(true);
    typingTimerRef.current = window.setTimeout(() => {
      setIsTyping(false);
      typingTimerRef.current = null;
    }, TYPING_DELAY_MS);
  };

  const handleResetChat = () => {
    if (typingTimerRef.current !== null) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    setIsTyping(false);
    const freshId = nextTurnIdRef.current++;
    setChatHistory([{ id: freshId, questionIndex: 0 }]);
  };

  return (
    <section
      id="faq"
      className="relative z-10 scroll-mt-16 bg-muted/40 py-12 lg:flex lg:min-h-[calc(100dvh-4rem)] lg:flex-col lg:justify-start lg:pt-16 lg:pb-16"
    >
      <div className="mx-auto w-full max-w-7xl space-y-4 px-6 text-center">
        {/* Centered Gen-Z 1-Line 2-Color Header (No Badge) */}
        <div className="mx-auto max-w-2xl space-y-2">
          <h2 className="text-balance text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            {t("faq.title_prefix")}{" "}
            <span className="text-primary">{t("faq.title_highlight")}</span>
          </h2>
          <p className="mx-auto max-w-xl text-pretty text-sm leading-relaxed text-muted-foreground sm:text-base">
            {t("faq.subtitle")}
          </p>
        </div>

        {/* Single Full-Width Scrollable Live Q&A Chat Console + Option 4 Composer Tray */}
        <Card
          size="sm"
          className="flex w-full flex-col overflow-hidden border border-border bg-card/45 backdrop-blur-xs text-left"
        >
          {/* Console Header: Room Title Left (No Icon) | Counter + Uniform Primary Discord CTA | Far-Right Corner Reset */}
          <CardHeader className="flex flex-col gap-3 border-b border-border/40 px-4 pb-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5">
            <div className="min-w-0 flex-1">
              <CardTitle className="text-xs font-bold tracking-tight text-foreground sm:truncate sm:text-sm">
                {t("landing.faq.chat_room_title")}
              </CardTitle>
              <CardDescription className="text-xs sm:truncate">
                {t("landing.faq.console_subtitle")}
              </CardDescription>
            </div>

            <div className="flex shrink-0 items-center justify-between gap-2 sm:justify-end">
              <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-muted-foreground">
                {t("landing.faq.message_count", {
                  count: chatHistory.length,
                })}
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={DISCORD_INVITE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    buttonVariants({ size: "lg" }),
                    LANDING_PRIMARY_CTA_CLASS,
                  )}
                >
                  <DiscordIcon className="h-3.5 w-3.5" />
                  <span className="text-xs font-bold tracking-tight">
                    {t("landing.discord.join_cta")}
                  </span>
                </a>
                <Separator
                  orientation="vertical"
                  className="mx-0.5 h-5 shrink-0 data-vertical:self-center"
                />
                <Button
                  type="button"
                  variant="link"
                  size="icon"
                  onClick={handleResetChat}
                  aria-label={t("landing.faq.reset_chat")}
                  title={t("landing.faq.reset_chat")}
                  className={TERMINAL_RESET_BUTTON_CLASS}
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </CardHeader>

          {/* Scrollable Full-History Conversation Thread (mt-auto inner wrapper preserves upward scroll) */}
          <CardContent
            ref={threadRef}
            role="log"
            aria-live="polite"
            aria-label={t("landing.faq.chat_room_title")}
            className="flex h-60 flex-col overflow-y-auto px-4 py-4 sm:h-65 sm:px-5 lg:h-[clamp(204px,29dvh,276px)]"
          >
            <div className="mt-auto space-y-4">
              {chatHistory.map((turn, idx) => {
                const item = faqQuestions[turn.questionIndex];
                if (!item) return null;
                const isLatest = idx === chatHistory.length - 1;
                const showTyping = isLatest && isTyping;

                return (
                  <div
                    key={turn.id}
                    data-faq-turn={isLatest ? "latest" : "previous"}
                    className={cn(
                      "space-y-2",
                      isLatest &&
                        "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200",
                    )}
                  >
                    <div className="flex justify-end">
                      <div className="max-w-[90%] rounded-2xl rounded-br-sm bg-primary px-4 py-2 text-xs font-semibold leading-snug text-primary-foreground sm:max-w-[75%] sm:text-[13px]">
                        {item.q}
                      </div>
                    </div>
                    <div className="flex justify-start">
                      <div className="max-w-[94%] rounded-2xl rounded-bl-sm border border-border/70 bg-background/70 px-4 py-2.5 text-xs leading-relaxed text-foreground sm:max-w-[78%] sm:text-[13px]">
                        {showTyping ? (
                          <span
                            aria-label={t("landing.faq.typing_label")}
                            className="inline-flex items-center gap-1.5 py-1"
                          >
                            <span className="size-1.5 rounded-full bg-primary motion-safe:animate-bounce" />
                            <span className="size-1.5 rounded-full bg-primary motion-safe:animate-bounce animation-delay-120" />
                            <span className="size-1.5 rounded-full bg-primary motion-safe:animate-bounce animation-delay-240" />
                          </span>
                        ) : (
                          item.a
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>

          {/* Bottom Option 4 Dock: Framed Chat Composer Tray */}
          <CardFooter className="mt-auto flex-col items-stretch border-t border-border/40 px-4 py-3 sm:px-5">
            <div
              data-faq-composer-tray="true"
              className="space-y-2 rounded-xl border border-border bg-background/70 p-2.5"
            >
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                  <MessageSquarePlus
                    aria-hidden="true"
                    className="size-3.5 shrink-0"
                  />
                  <span className="truncate">
                    {t("landing.faq.tray_placeholder")}
                  </span>
                </span>
                <span className="shrink-0 text-xs font-semibold text-primary">
                  {t("landing.faq.instant_send_label")}
                </span>
              </div>

              <div
                role="group"
                aria-label={t("landing.faq.prompts_label")}
                className="flex flex-wrap items-center gap-1.5"
              >
                {faqQuestions.map((item, idx) => {
                  const isLatest = idx === activeIdx;
                  const isAsked = askedIndices.has(idx);
                  const chipLabel = faqChips[idx] || item.q;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleAskQuestion(idx)}
                      aria-pressed={isLatest}
                      title={item.q}
                      className={cn(
                        "group inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:px-2.5 sm:py-1",
                        isLatest
                          ? "border-primary bg-primary/15 text-foreground"
                          : isAsked
                            ? "border-primary/45 bg-primary/10 text-foreground hover:border-primary"
                            : "border-border bg-card/85 text-foreground/90 hover:border-primary hover:bg-primary/10 hover:text-foreground",
                      )}
                    >
                      <span>{chipLabel}</span>
                      {isAsked ? (
                        <Check
                          aria-hidden="true"
                          className="size-3 shrink-0 text-primary"
                        />
                      ) : (
                        <SendHorizontal
                          aria-hidden="true"
                          className="size-3 shrink-0 text-primary opacity-70 transition-opacity duration-200 group-hover:opacity-100"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </CardFooter>
        </Card>
      </div>
    </section>
  );
}

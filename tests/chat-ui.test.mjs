import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = process.cwd();
const widgetPath = join(
  root,
  "src/features/chat/components/research-copilot.tsx",
);
const widget = readFileSync(widgetPath, "utf8");
const assetSignalTable = readFileSync(
  join(root, "src/features/market/components/asset-signal-table.tsx"),
  "utf8",
);
const terminalContext = readFileSync(
  join(root, "src/features/chat/terminal-context.ts"),
  "utf8",
);
const calculator = readFileSync(
  join(root, "src/features/learn/components/risk-calculator.tsx"),
  "utf8",
);
const calendar = readFileSync(join(root, "src/pages/calendar.tsx"), "utf8");
const learnContent = readFileSync(
  join(root, "src/features/learn/components/learn-content.tsx"),
  "utf8",
);
const globalCss = readFileSync(join(root, "src/index.css"), "utf8");
const landing = readFileSync(join(root, "src/pages/landing.tsx"), "utf8");
const subscription = readFileSync(
  join(root, "src/pages/subscription.tsx"),
  "utf8",
);
const testimonialSection = readFileSync(
  join(root, "src/features/testimonials/components/testimonial-section.tsx"),
  "utf8",
);
const assetDialog = readFileSync(
  join(root, "src/features/trading-plan/components/asset-detail-dialog.tsx"),
  "utf8",
);
const tradeDialog = readFileSync(
  join(root, "src/features/follow-trade/components/trade-detail-dialog.tsx"),
  "utf8",
);
const learnSimulator = readFileSync(
  join(root, "src/features/learn/components/learn-simulator-dialog.tsx"),
  "utf8",
);
const interactiveQuiz = readFileSync(
  join(root, "src/features/learn/components/interactive-quiz.tsx"),
  "utf8",
);
const journalSettings = readFileSync(
  join(root, "src/features/management/components/journal-settings-dialog.tsx"),
  "utf8",
);
const userTestimonial = readFileSync(
  join(root, "src/features/testimonials/components/user-testimonial-dialog.tsx"),
  "utf8",
);
const en = JSON.parse(
  readFileSync(join(root, "src/assets/locales/en.json"), "utf8"),
);
const id = JSON.parse(
  readFileSync(join(root, "src/assets/locales/id.json"), "utf8"),
);
const packageJson = JSON.parse(
  readFileSync(join(root, "package.json"), "utf8"),
);

function getPath(value, path) {
  return path.split(".").reduce((current, key) => current?.[key], value);
}

function stringValues(value) {
  if (typeof value === "string") return [value];
  if (!value || typeof value !== "object") return [];
  return Object.values(value).flatMap(stringValues);
}

test("Sensei loading copy has three localized messages ending in five periods", () => {
  const keys = ["thinking", "thinking_1", "thinking_2"];
  for (const locale of [en.chat, id.chat]) {
    assert.deepEqual(
      Object.keys(locale).filter((key) => /^thinking(?:_\d+)?$/.test(key)),
      keys,
    );
    for (const key of keys) assert.match(locale[key], /[^.]\.{5}$/);
  }
});

test("Sensei attaches dialog assets explicitly and keeps page snapshots outside the badge list", () => {
  assert.match(tradeDialog, /handleAskSensei = \(\) => \{\s*handingOffToSensei(?:Ref)?\.current = true;\s*dispatch\(uiActions\.openResearchCopilot\(researchContext\)\)/);
  assert.match(tradeDialog, /onCloseAutoFocus=\{\(event\) => \{\s*if \(handingOffToSensei\.current\) event\.preventDefault\(\)/);
  assert.doesNotMatch(tradeDialog, /setResearchContext|useEffect/);
  assert.match(assetDialog, /if \(researchContext\) \{\s*handingOffToSensei(?:Ref)?\.current = true;\s*dispatch\(uiActions\.openResearchCopilot\(researchContext\)\)/);
  assert.match(assetDialog, /onCloseAutoFocus=\{\(event\) => \{\s*if \(handingOffToSensei\.current\) event\.preventDefault\(\)/);
  assert.doesNotMatch(assetDialog, /\bsetResearchContext|useEffect/);
  assert.match(widget, /const sessionContext = terminalContext;/);
  assert.doesNotMatch(widget, /latestUserMessage\?\.terminalContext/);
  const submit = widget.slice(widget.indexOf("function handleSubmit"), widget.indexOf("function handleKeyDown"));
  assert.match(submit, /terminalContext: sessionContext,\s*pageContext,\s*marketContexts: sessionMarketContexts/);
  const badges = widget.slice(widget.indexOf("const contextItems:"), widget.indexOf("return (", widget.indexOf("const contextItems:")));
  assert.match(badges, /key: "terminal"/);
  assert.match(badges, /sessionMarketContexts\.map/);
  assert.doesNotMatch(badges, /pageContext|key: "page"/);
  assert.doesNotMatch(widget, /hiddenContextKeys\.has\("page"\)/);
  for (const locale of [id.chat, en.chat]) assert.equal(Object.hasOwn(locale, "context_pages"), false);
});

test("chat copy, locale parity, and widget primitives stay consistent", () => {
  assert.equal(
    existsSync(join(root, "src/components/shared/empty-state.tsx")),
    false,
  );
  assert.match(widget, /from ["']@\/components\/ui\/popover["']/);
  assert.match(widget, /PopoverTrigger/);
  assert.match(widget, /PopoverContent/);
  assert.match(widget, /forceMount/);
  assert.match(widget, /modal=\{false\}/);
  assert.match(widget, /from ["']@\/components\/ui\/message["']/);
  assert.match(widget, /MessageContent/);
  assert.doesNotMatch(widget, /MessageAvatar|UserRoundIcon/);
  assert.match(widget, /from ["']@\/components\/ui\/empty["']/);
  assert.match(widget, /<Empty\b/);
  assert.match(widget, /from ["']@\/components\/ui\/input-group["']/);
  assert.match(widget, /<InputGroup\b/);
  assert.match(widget, /role="alert"/);
  assert.match(widget, /aria-label=/);
  assert.match(widget, /aria-describedby=/);
  assert.match(widget, /aria-hidden="true"/);
  assert.match(widget, /motion-reduce:/);
  assert.equal(
    typeof packageJson.dependencies["react-markdown"],
    "string",
    "react-markdown must remain a direct dependency",
  );
  assert.equal(
    typeof packageJson.dependencies["remark-gfm"],
    "string",
    "remark-gfm must remain a direct dependency",
  );
  assert.match(widget, /from ["']react-markdown["']/);
  assert.match(widget, /from ["']remark-gfm["']/);
  assert.match(widget, /activeResearchContext/);
  assert.match(widget, /activePageContext/);
  assert.match(calendar, /setPageResearchContext\(pageContext\)/);
  assert.match(calculator, /kind: "calculator"/);
  assert.match(learnContent, /kind: "learn"/);
  assert.doesNotMatch(terminalContext, /accountBalance|maxRiskDollar|positionUnits/);
  const calculatorSnapshotStart = calculator.indexOf(
    "uiActions.setPageResearchContext({",
  );
  const calculatorSnapshotEnd = calculator.indexOf(
    "      }),",
    calculatorSnapshotStart,
  );
  const calculatorSnapshot = calculator.slice(
    calculatorSnapshotStart,
    calculatorSnapshotEnd,
  );
  assert.doesNotMatch(
    calculatorSnapshot,
    /accountBalance|maxRiskDollar|positionUnits|totalPositionValue|potentialRewardDollar/,
  );
  assert.match(widget, /researchCopilotRequestId/);
  assert.match(widget, /researchSessionId/);
  assert.match(widget, /const \[manualOpen, setManualOpen\] = useState\(false\)/);
  assert.match(
    widget,
    /const \[dismissedRequestId, setDismissedRequestId\] = useState\(0\)/,
  );
  assert.match(
    widget,
    /manualOpen \|\| researchCopilotRequestId > dismissedRequestId/,
    "research requests must derive the widget open state without an effect",
  );
  assert.doesNotMatch(widget, /eslint-disable react-hooks\/set-state-in-effect/);
  assert.doesNotMatch(widget, /handledRequestId|openRequested/);
  assert.match(widget, /open=\{open\}/);
  assert.match(widget, /aria-hidden=\{!open\}/);
  assert.match(widget, /onFocusOutside=\{\(event\) => event\.preventDefault\(\)\}/);
  assert.match(widget, /!open && "invisible pointer-events-none/);
  assert.match(widget, /onClick=\{\(\) => handleOpenChange\(false\)\}/);
  assert.match(widget, /terminalContext/);
  assert.match(widget, /sessionContext/);
  assert.match(widget, /context_label/);
  assert.match(widget, /clear_context/);
  assert.match(widget, /new ResizeObserver/);
  assert.match(widget, /visibleContextCount/);
  assert.match(widget, /chat\.more_contexts/);
  assert.match(widget, /<ContextBadges items=\{contextItems\}/);
  assert.match(
    assetSignalTable,
    /const COMPACT_SIGNAL_BADGE_CLASSNAME\s*=\s*\n?\s*"rounded-md text-\[10px\] font-bold uppercase tracking-wider"/,
  );
  assert.match(
    widget,
    /const TERMINAL_BADGE_CLASSNAME = cn\(\s*"rounded-md text-\[10px\] font-bold uppercase tracking-wider",\s*BADGE\.accent\.bg,\s*BADGE\.accent\.text,\s*BADGE\.accent\.border,/,
  );
  const contextChip = widget.slice(
    widget.indexOf("function ContextChip"),
    widget.indexOf("function ContextBadges"),
  );
  assert.match(contextChip, /TERMINAL_BADGE_CLASSNAME/);
  assert.match(contextChip, /min-h-5[\s\S]*pr-11 sm:pr-5/);
  assert.match(contextChip, /size-11[\s\S]*sm:size-5/);
  assert.match(contextChip, /wrap-anywhere/);
  const contextBadges = widget.slice(
    widget.indexOf("function ContextBadges"),
    widget.indexOf("function ChatSession"),
  );
  assert.match(
    contextBadges,
    /TERMINAL_BADGE_CLASSNAME[\s\S]*<PopoverTrigger asChild>[\s\S]*TERMINAL_BADGE_CLASSNAME/,
    "overflow trigger uses the same compact purple badge style as Sensei",
  );
  assert.match(
    contextBadges,
    /ref=\{moreRef\}[\s\S]*h-11 min-h-11 min-w-11 w-fit[\s\S]*sm:h-5 sm:min-h-5 sm:min-w-5/,
    "overflow measurement includes the trigger's actual responsive hit target",
  );
  assert.match(
    contextBadges,
    /h-11 min-h-11 min-w-11 w-fit p-0[\s\S]*sm:h-5 sm:min-h-5 sm:min-w-5/,
    "overflow trigger keeps a 44px mobile target and compact desktop target",
  );
  assert.match(widget, /remove: \(\) => clearContext\("terminal"\)/);
  assert.doesNotMatch(widget, /context_pages|pageContextSummary|clearContext\("page"\)/);
  assert.match(widget, /remove: \(\) => clearContext\("market", context\.symbol\)/);
  assert.match(
    widget,
    /flex shrink-0 items-center justify-between gap-3 border-b border-border\/40 bg-muted\/15 px-3 py-1\.5 md:px-4 md:py-2/,
    "chat toolbar keeps messages, contexts, and new chat in one compact shell",
  );
  assert.match(
    widget,
    /flex min-w-0 flex-1 flex-wrap items-center gap-2[\s\S]*?<ContextBadges items=\{contextItems\} disabled=\{busy\}[\s\S]*?<Button[\s\S]*?onClick=\{newChat\}/,
    "contexts wrap beside the message label while new chat keeps its own space",
  );
  assert.match(widget, /max-w-full/);
  assert.match(
    widget,
    /w-\[calc\(100vw-3rem\)\][\s\S]*md:w-170/,
    "Sensei panel must align with the page px-6 mobile gutter and retain desktop width",
  );
  assert.match(
    assetDialog,
    /className="sm:w-\[calc\(100%-2rem\)\] sm:max-w-4xl/,
    "Asset detail dialog is the width source of truth",
  );
  assert.match(
    tradeDialog,
    /<DialogContent className="sm:w-\[calc\(100%-2rem\)\] sm:max-w-4xl/,
    "Trade detail dialog is the width source of truth",
  );
  assert.match(
    assetDialog,
    /className="sm:w-\[calc\(100%-2rem\)\] sm:max-w-4xl max-h-\[85vh\]/,
    "Asset detail dialog is the height source of truth",
  );
  assert.match(
    tradeDialog,
    /<DialogContent className="sm:w-\[calc\(100%-2rem\)\] sm:max-w-4xl max-h-\[85vh\]/,
    "Trade detail dialog is the height source of truth",
  );
  const popoverContentStart = widget.indexOf("<PopoverContent", widget.indexOf("export function ResearchCopilot"));
  const panelCardStart = widget.indexOf("<Card", popoverContentStart);
  const popoverShell = widget.slice(popoverContentStart, panelCardStart);
  const panelCard = widget.slice(
    panelCardStart,
    widget.indexOf("<CardHeader", panelCardStart),
  );
  assert.match(
    popoverShell,
    /"w-auto max-w-none overflow-visible border-0 bg-transparent p-0 shadow-none ring-0/,
    "PopoverContent must remain a positioning-only shell",
  );
  assert.doesNotMatch(
    popoverShell,
    /w-\[calc\(100vw-|md:w-(?:166\.5|170)|max-h-/,
    "PopoverContent must not own panel dimensions",
  );
  assert.match(
    panelCard,
    /w-\[calc\(100vw-3rem\)\]/,
    "Sensei Card must own the mobile panel width",
  );
  assert.match(
    panelCard,
    /md:w-170/,
    "Sensei Card must own the desktop panel width",
  );
  assert.doesNotMatch(
    widget,
    /md:w-166\.5/,
    "old decimal desktop width must be removed",
  );
  assert.doesNotMatch(
    widget,
    /w-\[calc\(100vw-2\.375rem\)\]/,
    "old mobile panel gutter must be removed",
  );
  assert.match(
    learnSimulator,
    /<DialogContent className="w-\[calc\(100%-2rem\)\] sm:w-\[calc\(100%-3rem\)\] sm:max-w-312 max-h-\[85vh\]/,
    "Learn simulator must share Interactive Quiz sizing",
  );
  assert.match(
    interactiveQuiz,
    /<DialogContent className="w-\[calc\(100%-2rem\)\] sm:w-\[calc\(100%-3rem\)\] sm:max-w-312 max-h-\[85vh\]/,
    "Interactive Quiz remains the Learn dialog sizing source",
  );
  assert.match(
    journalSettings,
    /className="sm:w-\[calc\(100%-2rem\)\] sm:max-w-4xl max-h-\[85vh\] overflow-y-auto border border-border text-foreground"/,
    "Journal settings must share Trade Detail height",
  );
  assert.match(
    userTestimonial,
    /className="sm:w-\[calc\(100%-2rem\)\] sm:max-w-4xl max-h-\[85vh\] overflow-y-auto border border-border text-foreground"/,
    "User Testimonial must share Trade Detail height",
  );
  assert.doesNotMatch(
    learnSimulator,
    /sm:max-w-5xl|lg:max-w-6xl|w-\[96vw\]/,
    "Learn simulator must not retain its previous sizing",
  );
  assert.doesNotMatch(
    userTestimonial,
    /max-h-\[calc\(100vh-2rem\)\]|max-h-\[90dvh\]|sm:max-w-md/,
    "User Testimonial must not retain its previous sizing",
  );
  assert.doesNotMatch(
    journalSettings,
    /max-h-\[90dvh\]/,
    "Journal settings must not retain its previous height",
  );
  assert.match(panelCard, /h-110/);
  assert.match(panelCard, /min-h-0[\s\S]*overflow-hidden/);
  assert.match(panelCard, /sm:h-140/);
  assert.doesNotMatch(
    widget,
    /<Sheet|SheetContent|SheetTrigger/,
    "Sensei must not use Sheet after reverting to Popover",
  );
  assert.match(widget, /side="top"/);
  assert.match(widget, /align="center"/);
  assert.match(widget, /sideOffset=\{12\}/);
  assert.match(widget, /collisionPadding=\{12\}/);
  assert.doesNotMatch(
    widget,
    /<PopoverPrimitive\.(Portal|Content)/,
    "Sensei must continue using the shared Popover wrapper",
  );
  assert.match(widget, /formatResearchTimestamp/);
  assert.match(
    terminalContext,
    /Intl\.DateTimeFormat\("id-ID",[\s\S]*timeZone: "Asia\/Jakarta"/,
  );
  assert.match(terminalContext, /WIB/);
  assert.doesNotMatch(widget, /new Intl\.DateTimeFormat/);
  assert.match(globalCss, /@import "shadcn\/tailwind\.css";/);
  assert.doesNotMatch(globalCss, /@keyframes highlight|\.animate-highlight/);
  assert.match(
    landing,
    /<span className="shimmer">\{t\("hero\.badge"\)\}<\/span>/,
  );
  assert.match(
    testimonialSection,
    /<span className="shimmer">\{t\("testimonials\.badge"\)\}<\/span>/,
  );
  assert.match(
    subscription,
    /<span className="text-primary-foreground\/60 shimmer">[\s\S]*\{t\("subscription\.most_popular"\)\}/,
  );
  assert.doesNotMatch(
    `${landing}\n${testimonialSection}\n${subscription}`,
    /tw-shimmer|aria-hidden="true" className="pointer-events-none absolute inset-0/,
  );
  assert.equal(
    subscription.match(/<Badge className="absolute -top-2\.5/g)?.length,
    2,
    "subscription badges must straddle the card outline",
  );
  assert.doesNotMatch(subscription, /-top-6\.5/);
  assert.doesNotMatch(
    `${landing}\n${testimonialSection}\n${subscription}`,
    /animate-highlight|@keyframes highlight/,
  );
  assert.match(
    subscription,
    /className="font-bold transition-all text-xs cursor-pointer items-center gap-1\.5 tracking-tight"/,
    "subscription activation CTA remains the primary style source",
  );
  assert.match(
    subscription,
    /buttonVariants\(\{ variant: "secondary", size: "lg" \}\)[\s\S]*?"cursor-pointer transition-all group"/,
    "subscription contact CTA remains the secondary style source",
  );
  assert.match(
    landing,
    /buttonVariants\(\{ size: "lg" \}\)[\s\S]*?"font-bold transition-all text-xs cursor-pointer items-center gap-1\.5 tracking-tight"[\s\S]*?<Monitor className="h-3\.5 w-3\.5" \/>[\s\S]*?<span>\{t\("common\.open_terminal"\)\}<\/span>/,
    "market signal CTA must match the subscription primary style",
  );
  assert.match(
    landing,
    /buttonVariants\(\{ variant: "secondary", size: "lg" \}\)[\s\S]*?"cursor-pointer transition-all"[\s\S]*?<CreditCard className="h-3\.5 w-3\.5" \/>[\s\S]*?<span className="text-xs font-bold tracking-tight">[\s\S]*?\{t\("common\.view_plans"\)/,
    "tier CTA must match the subscription secondary style",
  );
  assert.match(
    testimonialSection,
    /const className =\s*variant === "secondary"\s*\? "cursor-pointer transition-all"\s*: "font-bold transition-all text-xs cursor-pointer items-center gap-1\.5 tracking-tight"/,
    "testimonial CTA must preserve subscription primary and secondary styles",
  );
  const contributionButton = testimonialSection.slice(
    testimonialSection.indexOf("const contributionButton ="),
    testimonialSection.indexOf("\n\n  return (", testimonialSection.indexOf("const contributionButton =")),
  );
  assert.equal(
    contributionButton.match(/<MessageSquareQuote className="h-3\.5 w-3\.5" \/>/g)?.length,
    1,
    "authenticated and unauthenticated testimonial CTAs share a fixed-size icon",
  );
  assert.doesNotMatch(
    contributionButton,
    /transition-transform|group-hover:scale|variant === "secondary" \? \(/,
    "testimonial CTA icons and labels must not scale or duplicate by variant",
  );
  assert.match(testimonialSection, /contributionButton\("secondary"\)/);
  assert.match(testimonialSection, /contributionButton\(\)/);
  assert.doesNotMatch(
    `${landing}\n${testimonialSection}`,
    /rounded-xl h-11 px-8|mr-2 h-4 w-4/,
    "target CTAs must not retain the previous oversized button styling",
  );
  assert.match(widget, /whitespace-nowrap/);
  assert.match(widget, /<ReactMarkdown\b/);
  assert.match(widget, /skipHtml/);
  assert.match(widget, /remarkPlugins=\{\[remarkGfm\]\}/);
  assert.match(widget, /allowedElements/);
  assert.match(widget, /createChatMarkdownComponents/);
  assert.match(widget, /components=\{components\}/);
  assert.doesNotMatch(widget, /normalizeAssistantMarkdown/);
  assert.match(widget, /\{content\}\s*<\/ReactMarkdown>/);
  assert.match(widget, /copyResponse\([\s\S]*message\.id,\s*message\.content\)/);
  assert.match(widget, /rel="noopener noreferrer"/);
  assert.doesNotMatch(
    widget,
    /remark-math|rehype-katex|MathJax|katex/,
    "chat markdown must not add a math renderer dependency",
  );
  assert.doesNotMatch(
    widget,
    /function renderInlineMarkdown|function renderAssistantMarkdown|renderAssistantMarkdown/,
  );
  assert.match(widget, /<strong/);
  assert.match(widget, /<em/);
  assert.match(widget, /<del/);
  assert.match(widget, /<code/);
  assert.match(widget, /<blockquote/);
  assert.match(widget, /<hr/);
  assert.match(widget, /type SubmitEvent,/);
  assert.match(
    widget,
    /function handleSubmit\(event: SubmitEvent<HTMLFormElement>\)/,
  );
  assert.doesNotMatch(widget, /\bFormEvent\b/);
  assert.match(widget, /table:/);
  assert.match(widget, /min-w-md/);
  for (const element of [
    "blockquote",
    "hr",
    "table",
    "thead",
    "tbody",
    "tr",
    "th",
    "td",
  ]) {
    assert.match(widget, new RegExp(`"${element}"`));
  }
  assert.match(widget, /list-decimal/);
  assert.match(widget, /list-disc/);
  assert.match(widget, /max-w-full overflow-x-auto/);
  assert.match(widget, /bg-background\/70/);
  assert.match(widget, /border border-border\/60/);
  assert.match(widget, /focus-visible:ring-2 focus-visible:ring-ring/);
  assert.match(widget, /AssistantCodeBlock/);
  assert.match(widget, /language === "chart"/);
  assert.match(widget, /AssistantChart/);
  assert.match(widget, /relativePerformance/);
  assert.match(widget, /navigator\.clipboard\.writeText\(source\)/);
  assert.match(widget, /marketContexts/);
  assert.match(widget, /activePageContext/);
  assert.match(widget, /refreshMarketContext/);
  assert.match(widget, /onMarketContexts/);
  assert.doesNotMatch(widget, /resolveMarketResearchContexts|isMarketContextFollowUp/);
  const messageRowsStart = widget.indexOf(
    "{messages.map((message, index) =>",
  );
  const waitingStateStart = widget.indexOf(
    "{waitingForFirstToken ? (",
    messageRowsStart,
  );
  const messageRows = widget.slice(messageRowsStart, waitingStateStart);
  assert.match(
    messageRows,
    /align=\{message\.role === "user" \? "end" : "start"\}/,
    "bubbles must follow the same alignment as their Message row",
  );
  assert.match(
    messageRows,
    /<Bubble\s+align="end"\s+variant="default"\s+className="max-w-full"\s*>/,
  );
  assert.doesNotMatch(messageRows, /Bubble variant="muted"[\s\S]*assistant/);
  assert.doesNotMatch(messageRows, /MessageAvatar|UserRoundIcon|BotIcon/);
  assert.match(
    messageRows,
    /message\.role === "assistant"\s*\? "w-full gap-0"\s*:\s*"w-fit max-w-\[92%\] sm:max-w-\[80%\]"/,
    "assistant answers use the available width while user messages stay compact",
  );
  assert.match(messageRows, /<AssistantMarkdown/);
  assert.match(messageRows, /max-w-\[92%\] sm:max-w-\[80%\]/);
  assert.match(messageRows, /<MessageFooter className="gap-1 pt-1">/);
  assert.doesNotMatch(
    widget,
    /MessageHeader/,
    "chat rows should not render sender names",
  );
  const assistantRow = messageRows.slice(
    messageRows.indexOf('{message.role === "assistant" ? ('),
    messageRows.indexOf(") : (", messageRows.indexOf('{message.role === "assistant" ? (')),
  );
  assert.doesNotMatch(
    assistantRow,
    /<Bubble/,
    "assistant answers stay flat rather than nesting rich content in a bubble",
  );
  assert.match(messageRows, /size-11 sm:size-8/);
  assert.match(
    messageRows,
    /className=\{cn\(\s*"size-11 sm:size-8",\s*CHAT_GHOST_CONTROL_CLASSNAME,\s*\)\}[\s\S]*aria-label=\{t\("chat\.retry"\)\}/,
    "assistant retry uses the same visual and touch target as response copy",
  );
  const loadingStateEnd = widget.indexOf("{error ? (", waitingStateStart);
  const loadingState = widget.slice(waitingStateStart, loadingStateEnd);
  assert.match(loadingState, /<ThinkingStatus key=\{lastMessage.id\}/);
  const thinking = widget.slice(widget.indexOf("function ThinkingStatus"), widget.indexOf("type ContextBadgeItem"));
  assert.match(thinking, /<Marker role="status"/);
  assert.match(thinking, /shimmer/);
  assert.match(thinking, /prefers-reduced-motion/);
  assert.match(thinking, /clearInterval\(timer\)/);
  assert.match(thinking, /aria-hidden="true"/);
  assert.doesNotMatch(thinking, /<Bubble|bg-muted|border-border|rounded/);
  const errorState = widget.slice(
    loadingStateEnd,
    widget.indexOf("</MessageScrollerContent>", loadingStateEnd),
  );
  assert.doesNotMatch(errorState, /MessageAvatar|BotIcon/);
  assert.doesNotMatch(errorState, /rounded-2xl/);
  assert.match(errorState, /<div className="flex min-w-0 items-end gap-1\.5">/);
  assert.match(
    errorState,
    /<Bubble variant="destructive" role="alert">[\s\S]*<Button[\s\S]*size="icon-sm"[\s\S]*size-11 shrink-0[\s\S]*sm:size-8[\s\S]*chat\.retry[\s\S]*RefreshCcwIcon/,
    "error retry must be an icon button beside the destructive bubble",
  );
  assert.match(errorState, /aria-label=\{t\("chat\.retry"\)\}/);
  assert.match(errorState, /title=\{t\("chat\.retry"\)\}/);
  assert.match(errorState, /onClick=\{\(\) => retryFrom\(failedIndex\)\}/);
  assert.doesNotMatch(
    errorState,
    /<MessageFooter[\s\S]*chat\.retry/,
    "error retry must not render a visible text label or footer",
  );
  assert.doesNotMatch(
    errorState,
    />\s*\{t\("chat\.retry"\)\}\s*<\/Button>/,
    "error retry must not render a visible text label",
  );
  const triggerStart = widget.indexOf("<PopoverTrigger asChild>", widget.indexOf("export function ResearchCopilot"));
  const triggerEnd = widget.indexOf("</PopoverTrigger>", triggerStart);
  const trigger = widget.slice(triggerStart, triggerEnd);
  assert.match(trigger, /<Button\b/);
  assert.match(trigger, /size="lg"/);
  assert.match(trigger, /h-11/);
  assert.match(trigger, /min-h-11/);
  assert.match(trigger, /w-fit/);
  assert.match(trigger, /max-w-\[calc\(100vw-2rem\)\]/);
  assert.match(trigger, /px-3/);
  assert.match(trigger, /md:h-9 md:min-h-0 md:min-w-(?:\[360px\]|90) md:w-fit/);
  assert.match(trigger, /inset-x-0/);
  assert.match(trigger, /mx-auto/);
  assert.doesNotMatch(trigger, /h-11 w-11/);
  assert.match(
    trigger,
    /flex min-w-0 flex-1 items-center gap-1\.5 whitespace-nowrap/,
    "Sensei label cluster stays on one line across mobile and desktop",
  );
  assert.match(trigger, /RabaLaba/);
  assert.match(
    trigger,
    /<span className="[^\"]*uppercase[^\"]*">\s*RabaLaba/,
    "floating widget brand uses CSS uppercase",
  );
  assert.match(trigger, /<Badge\b/);
  assert.match(trigger, /variant="outline"/);
  assert.match(trigger, /TERMINAL_BADGE_CLASSNAME/);
  assert.match(trigger, /chat\.sensei/);
  assert.doesNotMatch(trigger, /chat\.ask/);
  assert.match(trigger, /className={cn\(\s*"shrink-0"/);
  assert.match(trigger, /<kbd[\s\S]*shortcutHint[\s\S]*<\/kbd>/);
  assert.match(
    widget,
    /const CHAT_KEYCAP_CLASSNAME =\s*"rounded border border-border\/80 bg-background\/60 px-1\.5 py-0\.5 font-mono text-\[10px\] font-medium leading-none text-muted-foreground"/,
  );
  assert.equal(
    widget.match(/className=\{CHAT_KEYCAP_CLASSNAME\}/g)?.length,
    2,
    "both composer keycaps must share one style source",
  );
  assert.match(
    trigger,
    /className=\{cn\([\s\S]*CHAT_KEYCAP_CLASSNAME/,
    "floating widget keycap must reuse the composer keycap style",
  );
  assert.match(trigger, /aria-keyshortcuts="Shift\+\//);
  assert.match(
    trigger,
    /hidden shrink-0 md:ml-auto md:inline-flex/,
  );
  assert.match(trigger, /group-hover:text-white/);
  assert.match(trigger, /group-data-\[state=open\]:text-white/);
  assert.doesNotMatch(
    trigger,
    /group-hover:text-primary|group-data-\[state=open\]:text-primary/,
    "RabaLaba must not switch to the primary color on hover or open",
  );
  assert.doesNotMatch(
    trigger,
    /bg-primary\/15|border-primary\/30|shadow-xs|md:size-8\.5/,
    "Sensei icon must not use the old visual container",
  );
  for (const cardToken of [
    "rounded-xl",
    "border border-border",
    "bg-card/45",
    "backdrop-blur-xs",
    "ring-1 ring-foreground/10",
  ]) {
    assert.match(
      trigger,
      new RegExp(cardToken.replaceAll("/", "\\/")),
      `Sensei trigger must retain testimonial card token: ${cardToken}`,
    );
  }
  assert.doesNotMatch(
    trigger,
    /rounded-2xl|border-primary\/25|bg-card\/95|shadow-xl|shadow-2xl/,
    "Sensei trigger must not use the old pill/glow surface",
  );
  assert.match(
    widget,
    /id="research-copilot-hint"[\s\S]*aria-label=\{t\("chat\.composer_hint"\)\}[\s\S]*flex min-w-0 flex-1 flex-wrap items-center gap-1/,
    "composer hint stays accessible and wraps safely on narrow screens",
  );
  assert.match(widget, /<kbd className=\{CHAT_KEYCAP_CLASSNAME\}>Enter<\/kbd>/);
  assert.match(
    widget,
    /<span>\{t\("chat\.composer_send"\)\}<\/span>/,
  );
  assert.match(
    widget,
    /<kbd className=\{CHAT_KEYCAP_CLASSNAME\}>Shift \+ Enter<\/kbd>/,
  );
  assert.match(
    widget,
    /<span>\{t\("chat\.composer_newline"\)\}<\/span>/,
  );
  for (const openStateToken of [
    "data-[state=open]:bg-card/60",
  ]) {
    assert.ok(
      trigger.includes(openStateToken),
      `Sensei trigger must mirror hover styling while open: ${openStateToken}`,
    );
  }
  assert.doesNotMatch(
    trigger,
    /(?:hover:|data-\[state=open\]:|active:)-?translate|scale-/,
    "chat launcher interactions must not shift or resize on hover",
  );
  assert.doesNotMatch(
    trigger,
    /rotate/,
    "Sensei trigger robot icon must not tilt or rotate",
  );
  assert.match(trigger, /BotIcon/);
  assert.match(trigger, /chat\.open/);
  const panelHeaderStart = widget.indexOf('<CardHeader className="shrink-0');
  const panelHeaderEnd = widget.indexOf("</CardHeader>", panelHeaderStart);
  const panelHeader = widget.slice(panelHeaderStart, panelHeaderEnd);
  assert.match(panelHeader, /<CardTitle className="[^\"]*uppercase[^\"]*">[\s\S]*RabaLaba/);
  assert.match(panelHeader, /<Badge[\s\S]*chat\.sensei/);
  assert.match(panelHeader, /TERMINAL_BADGE_CLASSNAME/);
  assert.doesNotMatch(panelHeader, /chat\.ask(?!_)/);
  assert.match(widget, /event\.code !== "Slash"/);
  assert.match(widget, /!event\.shiftKey/);
  assert.match(widget, /event\.metaKey/);
  assert.match(widget, /event\.ctrlKey/);
  assert.match(widget, /event\.altKey/);
  assert.match(widget, /event\.shiftKey/);
  assert.match(widget, /event\.repeat/);
  assert.match(widget, /target\.isContentEditable/);
  assert.match(widget, /\["INPUT", "TEXTAREA", "SELECT"\]\.includes\(target\.tagName\)/);
  assert.match(widget, /handleOpenChange\(!open\)/);
  assert.match(widget, /setDismissedRequestId\(researchCopilotRequestId\)/);
  const openChangeStart = widget.indexOf("const handleOpenChange");
  const openChangeEnd = widget.indexOf("useEffect(() => {", openChangeStart);
  const openChange = widget.slice(openChangeStart, openChangeEnd);
  assert.doesNotMatch(
    openChange,
    /clearResearchContext/,
    "the global launcher must clear only the asset context, preserving page snapshots",
  );
  assert.match(openChange, /if \(nextOpen\) dispatch\(uiActions\.setResearchContext\(null\)\)/);
  assert.doesNotMatch(openChange, /setMessages|setDraft|setPageResearchContext/);
  const newChatStart = widget.indexOf("function newChat() {");
  const newChatEnd = widget.indexOf("function retryFrom", newChatStart);
  const newChat = widget.slice(newChatStart, newChatEnd);
  assert.match(newChat, /stop\(\)/);
  assert.match(newChat, /setMessages\(\[\]\)/);
  assert.match(newChat, /setDraft\(""\)/);
  assert.match(newChat, /setError\(null\)/);
  assert.match(newChat, /setFailedUserId\(null\)/);
  assert.match(newChat, /setCopiedId\(null\)/);
  assert.match(newChat, /setPromptTemplateConfig\(randomPromptTemplates\(\)\)/);
  assert.match(newChat, /dispatch\(uiActions\.setResearchContext\(null\)\)/);
  assert.doesNotMatch(newChat, /clearResearchContext|setPageResearchContext/);
  assert.match(widget, /\{messages\.length > 0 \|\| contextItems\.length > 0 \? \(/);
  assert.match(widget, /onClick=\{newChat\}/);
  const requestAssistantStart = widget.indexOf(
    "async function requestAssistant",
  );
  const handleSubmitStart = widget.indexOf(
    "function handleSubmit",
    requestAssistantStart,
  );
  const requestAssistant = widget.slice(requestAssistantStart, handleSubmitStart);
  assert.match(
    requestAssistant,
    /message\.id !== assistantId \|\| message\.content/,
    "failed requests must remove only the empty assistant placeholder",
  );
  assert.doesNotMatch(
    requestAssistant,
    /setMessages\(\[\]\)/,
    "failed requests must preserve existing chat history",
  );
  assert.doesNotMatch(widget, /setOpen/);
  assert.doesNotMatch(widget, /event\.code !== "Space"|Control\+Shift\+Space Meta\+Shift\+Space/);
  assert.doesNotMatch(widget, /dangerouslySetInnerHTML|rehype-raw/);
  assert.match(
    widget,
    /text: t\(`chat\.prompts\.\$\{template\.key\}`\)/,
  );
  assert.match(widget, /function randomPromptTemplates\(\)/);
  assert.match(
    widget,
    /new Set\(PROMPT_TEMPLATE_CONFIG\.map\(\(\{ accent \}\) => accent\)\)/,
  );
  assert.match(widget, /return accents\.map\(\(accent\) =>/);
  assert.match(
    widget,
    /initialSnapshot\?\.promptTemplateConfig \?\? randomPromptTemplates\(\)/,
  );
  assert.match(widget, /type ChatSessionSnapshot =/);
  assert.match(widget, /sessionStoreRef\.current\.snapshot = \{/);
  assert.match(widget, /sessionStoreRef\.current\.snapshot = null/);
  assert.match(
    widget,
    /snapshot\.messages\.filter\([\s\S]*message\.role === "user" \|\| message\.content/,
    "closing a busy chat must not restore an empty assistant placeholder",
  );
  assert.match(widget, /setPromptTemplateConfig\(randomPromptTemplates\(\)\)/);
  assert.match(widget, /promptTemplateConfig\.map\(/);
  assert.match(widget, /<EmptyHeader className="w-full items-start/);
  assert.match(widget, /<div className="w-full space-y-1 text-left">/);
  assert.doesNotMatch(widget, /text-center/);
  const promptStart = widget.indexOf("{promptTemplates.map((template) => (");
  const promptEnd = widget.indexOf("</EmptyContent>", promptStart);
  const promptSection = widget.slice(promptStart, promptEnd);
  assert.match(promptSection, /<Card\b/);
  assert.doesNotMatch(promptSection, /<Button\b/);
  assert.match(
    promptSection,
    /group w-full cursor-pointer select-none rounded-lg border border-border py-0 transition-colors duration-200/,
  );
  assert.match(promptSection, /hover:border-primary hover:bg-muted\/50/);
  assert.match(promptSection, /role="button"/);
  assert.match(promptSection, /tabIndex=\{0\}/);
  assert.match(promptSection, /aria-label=\{template\.text\}/);
  assert.match(promptSection, /event\.key === "Enter" \|\| event\.key === " "/);
  assert.match(promptSection, /template\.accent/);
  assert.match(promptSection, /justify-between/);
  assert.match(promptSection, /min-h-12/);
  assert.match(promptSection, /px-3 py-2/);
  assert.match(promptSection, /md:px-4/);
  assert.match(promptSection, /<template\.icon/);
  const accentValues = [
    ...widget.matchAll(/accent:\s*(?:"([^"]+)"|\n\s*"([^"]+)")/g),
  ].map((match) => match[1] ?? match[2]);
  assert.equal(accentValues.length, 8, "all eight templates need an accent");
  assert.equal(
    new Set(accentValues).size,
    3,
    "three visible templates must map to three unique accent groups",
  );
  assert.match(assetDialog, /buildAssetResearchContext/);
  assert.doesNotMatch(assetDialog, /\bsetResearchContext/);
  assert.match(assetDialog, /openResearchCopilot/);
  assert.match(assetDialog, /chat\.ask_sensei/);
  assert.match(
    assetDialog,
    /variant="ghost"\s+size="icon-sm"[\s\S]*?chat\.ask_sensei[\s\S]*?className="size-11 cursor-pointer sm:size-7"[\s\S]*?<Bot className="size-3\.5"/,
  );
  assert.match(
    assetDialog,
    /<DialogClose asChild>\s*<Button\s+type="button"\s+variant="ghost"\s+size="icon-sm"\s+onClick=\{handleAskSensei\}[\s\S]*?<\/Button>\s*<\/DialogClose>/,
    "asset handoff must close its detail dialog",
  );
  assert.doesNotMatch(
    assetDialog,
    /chat\.ask_sensei[\s\S]*?<span className="hidden sm:inline">/,
  );
  assert.match(tradeDialog, /buildTradeResearchContext/);
  assert.doesNotMatch(tradeDialog, /setResearchContext/);
  assert.match(tradeDialog, /openResearchCopilot/);
  assert.match(tradeDialog, /chat\.ask_sensei/);
  assert.match(
    tradeDialog,
    /variant="ghost"\s+size="icon-sm"[\s\S]*?chat\.ask_sensei[\s\S]*?className="size-11 cursor-pointer sm:size-7"[\s\S]*?<Bot className="size-3\.5"/,
  );
  assert.match(
    tradeDialog,
    /<DialogClose asChild>\s*<Button\s+type="button"\s+variant="ghost"\s+size="icon-sm"\s+onClick=\{handleAskSensei\}[\s\S]*?<\/Button>\s*<\/DialogClose>/,
    "trade handoff must close its detail dialog",
  );
  assert.doesNotMatch(
    tradeDialog,
    /chat\.ask_sensei[\s\S]*?<span className="hidden sm:inline">/,
  );
  for (const key of [
    "thesis",
    "invalidation",
    "risk",
    "entry",
    "context",
    "management",
    "catalyst",
    "timeframe",
  ]) {
    assert.match(widget, new RegExp(`key: "${key}"`));
  }
  assert.doesNotMatch(widget, /panelRef|document\.activeElement/);
  const widgetWithoutBrandCopy = widget
    .replaceAll(/>\s*RabaLaba\s*<\/span>/g, "></span>")
    .replace(/>\s*RabaLaba\s*<\/CardTitle>/, "></CardTitle>")
    .replaceAll(/>\s*(?:Enter|Shift \+ Enter)\s*<\/kbd>/g, "></kbd>");
  assert.doesNotMatch(
    widgetWithoutBrandCopy,
    />\s*[A-Za-z][^<{]*<\/[A-Za-z]/,
    "visible widget copy must come from translations",
  );

  assert.deepEqual(
    Object.keys(en.chat),
    Object.keys(id.chat),
    "EN/ID chat keys differ",
  );
  assert.equal(en.chat.placeholder, "Ask Sensei…");
  assert.equal(id.chat.placeholder, "Tanya Sensei…");
  assert.equal(en.chat.composer_send, "send");
  assert.equal(id.chat.composer_send, "kirim");
  assert.equal(en.chat.composer_newline, "new line");
  assert.equal(id.chat.composer_newline, "baris baru");
  assert.equal(en.chat.thinking, "Sensei is brewing data.....");
  assert.equal(id.chat.thinking, "Sensei lagi ngeracik data.....");
  assert.equal(en.chat.shortcut_hint, "Shift + /");
  assert.equal(id.chat.shortcut_hint, "Shift + /");

  const requiredKeys = [
    "title",
    "description",
    "badge",
    "open",
    "shortcut_hint",
    "close",
    "new_chat",
    "empty_title",
    "empty_description",
    "login_title",
    "login_description",
    "loading",
    "sensei",
    "thinking",
    "input_label",
    "placeholder",
    "composer_hint",
    "composer_send",
    "composer_newline",
    "send",
    "stop",
    "copy",
    "copied",
    "copy_failed",
    "retry",
    "scroll_latest",
    "messages_label",
    "prompts.thesis",
    "prompts.invalidation",
    "prompts.risk",
    "prompts.entry",
    "prompts.context",
    "prompts.management",
    "prompts.catalyst",
    "prompts.timeframe",
    "errors.auth",
    "errors.input",
    "errors.rate",
    "errors.unavailable",
  ];
  for (const key of requiredKeys) {
    assert.equal(typeof getPath(en.chat, key), "string", `EN missing chat.${key}`);
    assert.equal(typeof getPath(id.chat, key), "string", `ID missing chat.${key}`);
  }

  const copyValues = [
    ...stringValues(en.chat),
    en.common.load_error_title,
    en.common.load_error_description,
    ...stringValues(id.chat),
    id.common.load_error_title,
    id.common.load_error_description,
  ];
  const forbiddenPronoun =
    /\b(?:i|me|my|mine|we|us|our|ours|you|your|yours|they|them|their|theirs|aku|saya|kami|kita|kamu|kalian|mereka|anda|gue|lo)\b/i;
  for (const copy of copyValues) {
    assert.doesNotMatch(copy, forbiddenPronoun, `forbidden pronoun in: ${copy}`);
    assert.doesNotMatch(copy, /-/, `ASCII dash in: ${copy}`);
  }

  const pairedPaths = [
    ...requiredKeys,
    "title",
    "description",
  ];
  for (const path of pairedPaths) {
    if (path === "placeholder") continue;
    const enCopy = getPath(en.chat, path);
    const idCopy = getPath(id.chat, path);
    const ratio = idCopy.length / enCopy.length;
    assert.ok(
      ratio >= 0.65 && ratio <= 1.6,
      `copy length is unbalanced for chat.${path}: ${enCopy.length}/${idCopy.length}`,
    );
  }
  for (const key of ["load_error_title", "load_error_description"]) {
    const ratio = id.common[key].length / en.common[key].length;
    assert.ok(
      ratio >= 0.65 && ratio <= 1.6,
      `copy length is unbalanced for common.${key}`,
    );
  }
});

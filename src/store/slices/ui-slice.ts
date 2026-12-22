import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type {
  PageResearchContext,
  TerminalResearchContext,
} from "@/features/chat/terminal-context";

interface UIState {
  // Global page loading (YouTube-style top bar)
  isPageLoading: boolean;
  activeResearchContext: TerminalResearchContext | null;
  activePageContext: PageResearchContext | null;
  researchCopilotRequestId: number;
}

const initialState: UIState = {
  isPageLoading: false,
  activeResearchContext: null,
  activePageContext: null,
  researchCopilotRequestId: 0,
};

const uiSlice = createSlice({
  name: "ui",
  initialState,
  reducers: {
    setPageLoading(state, action: PayloadAction<boolean>) {
      state.isPageLoading = action.payload;
    },
    setResearchContext(
      state,
      action: PayloadAction<TerminalResearchContext | null>,
    ) {
      state.activeResearchContext = action.payload;
    },
    setPageResearchContext(
      state,
      action: PayloadAction<PageResearchContext | null>,
    ) {
      state.activePageContext = action.payload;
    },
    openResearchCopilot(
      state,
      action: PayloadAction<TerminalResearchContext>,
    ) {
      state.activeResearchContext = action.payload;
      state.researchCopilotRequestId += 1;
    },
    clearResearchContext(state) {
      state.activeResearchContext = null;
      state.activePageContext = null;
      state.researchCopilotRequestId = 0;
    },
  },
});

export const uiActions = uiSlice.actions;
export default uiSlice.reducer;

export type ActiveOperation = {
  operationId: string;
  tabId: number;
  videoId: string;
  controller: AbortController;
};

export function createOperationRegistry() {
  const byTab = new Map<number, ActiveOperation>();
  return {
    start(
      tabId: number,
      videoId: string,
      operationId: string = crypto.randomUUID(),
    ): ActiveOperation {
      byTab.get(tabId)?.controller.abort();
      const operation = { operationId, tabId, videoId, controller: new AbortController() };
      byTab.set(tabId, operation);
      return operation;
    },
    isCurrent(operation: ActiveOperation): boolean {
      return byTab.get(operation.tabId) === operation && !operation.controller.signal.aborted;
    },
    cancel(operationId: string): void {
      for (const [tabId, operation] of byTab) {
        if (operation.operationId === operationId) {
          operation.controller.abort();
          byTab.delete(tabId);
        }
      }
    },
    cancelTab(tabId: number): void {
      byTab.get(tabId)?.controller.abort();
      byTab.delete(tabId);
    },
    videoChanged(tabId: number, videoId: string | null): void {
      const operation = byTab.get(tabId);
      if (operation && operation.videoId !== videoId) {
        operation.controller.abort();
        byTab.delete(tabId);
      }
    },
  };
}

export type OperationRegistry = ReturnType<typeof createOperationRegistry>;

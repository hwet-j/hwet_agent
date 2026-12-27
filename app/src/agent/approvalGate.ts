import type { AgentTool } from './tool';

type Confirm = (tool: AgentTool, input: Record<string, unknown>) => Promise<boolean>;

/**
 * 한 요청(이번 메시지) 안에서의 승인 관리.
 * 확인이 필요한 도구는 처음 한 번만 묻고, 승인하면 같은 요청 안의 같은 도구 호출은 다시 묻지 않는다
 * (여러 건을 처리할 때 건마다 승인하지 않게). 거부한 도구는 기억하지 않아 다시 요청하면 또 묻는다.
 * confirmEach 도구는 승인을 기억하지 않고 건마다 묻는다.
 */
export function createApprovalGate(confirm: Confirm) {
  const approved = new Set<string>();
  return async (tool: AgentTool, input: Record<string, unknown>): Promise<boolean> => {
    if (!tool.needsConfirm) return true;
    if (approved.has(tool.name)) return true;
    if ((await tool.skipConfirm?.()) ?? false) return true;
    if (!(await confirm(tool, input))) return false;
    if (!tool.confirmEach) approved.add(tool.name);
    return true;
  };
}

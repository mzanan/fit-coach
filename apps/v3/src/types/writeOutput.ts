export interface WriteOutput {
  toolCallId: string;
  toolName: string;
  logged: boolean;
  error?: string;
  output?: unknown;
}

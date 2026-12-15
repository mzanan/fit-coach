import { tool, type ToolExecutionOptions, type ToolSet } from "ai";
import {
  COACH_READ_TOOLS,
  coachToolSpecs,
  type CoachToolName,
  needsCardApproval,
} from "@/lib/ai/coachToolSpecs";
import {
  capToolOutput,
  memoryOutputText,
  TOOL_FAILURE,
} from "@/lib/ai/toolOutputCap";
import { withToolRules } from "@/lib/ai/toolRules";
import { hasToolCall } from "@/lib/ai/recoveredStep";
import type { JobId, WorkerGateway } from "./gateway";
import { writeDayAccepted } from "@/lib/writeDay";

export interface ToolTarget {
  gateway: WorkerGateway;
  jobId: JobId;
  attempt: number;
  stepIndex: number;
  today: string;
  allowWrite: boolean;
}

function parsedOutput(raw: string | null): unknown {
  if (raw === null) throw new Error("The job is no longer this worker's");
  return JSON.parse(raw);
}

export function workerTools(target: ToolTarget): ToolSet {
  const specs = coachToolSpecs(target.allowWrite);
  const tools: ToolSet = {};
  const write = async (
    name: string,
    input: unknown,
    { toolCallId, messages }: ToolExecutionOptions<unknown>,
  ) =>
    parsedOutput(
      await target.gateway.write(target.jobId, target.attempt, {
        stepIndex: target.stepIndex,
        toolCallId,
        inThread: hasToolCall(messages, toolCallId),
        tool: name,
        input,
        today: target.today,
        allowWrite: target.allowWrite,
      }),
    );
  for (const name of COACH_READ_TOOLS) {
    const spec = specs[name];
    tools[name] =
      name === "memory"
        ? tool({
            description: spec.description,
            inputSchema: spec.inputSchema,
            execute: async (input, options) =>
              memoryOutputText(await write(name, input, options)),
          })
        : tool({
            description: spec.description,
            inputSchema: spec.inputSchema,
            execute: async (input) => {
              try {
                return capToolOutput(
                  parsedOutput(
                    await target.gateway.read(target.jobId, target.attempt, {
                      tool: name,
                      input,
                      today: target.today,
                    }),
                  ),
                );
              } catch {
                return TOOL_FAILURE;
              }
            },
          });
  }
  if (target.allowWrite) {
    for (const name of Object.keys(specs) as CoachToolName[]) {
      if (tools[name]) continue;
      const spec = specs[name];
      tools[name] = tool({
        description: spec.description,
        inputSchema: spec.inputSchema,
        needsApproval: needsCardApproval(name)
          ? (input: unknown) => writeDayAccepted(input, target.today)
          : false,
        execute: async (input, options) => await write(name, input, options),
      });
    }
  }
  return withToolRules(tools);
}

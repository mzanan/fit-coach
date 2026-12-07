import { toolsRoutingWith } from "@/lib/ai/modelCatalog";
import { userAction } from "../functions";
import { catalogSources } from "../model/catalogSources";
import { loadModelRef } from "../model/modelRef";

export const toolsAvailable = userAction({
  args: {},
  handler: async (ctx): Promise<boolean> => {
    const ref = await loadModelRef(ctx, ctx.userId);
    if (!ref) return false;
    try {
      return (await toolsRoutingWith(ref, catalogSources(ctx))) !== null;
    } catch {
      return false;
    }
  },
});

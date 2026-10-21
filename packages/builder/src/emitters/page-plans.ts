import type { Emitter } from "@starches/contracts";

import { compilePagePlans } from "../page-plans";
import { sharedResult, type GraphsResult } from "./graphs";

/** Compiles the page templates into plans and leaves the written graph ids in `ctx.shared.pagePlans`. */
export const pagePlansEmitter: Emitter = {
    name: "page-plans",
    formatVersion: 1,
    async emit(_entries, ctx) {
        const { modelGraphs } = sharedResult<GraphsResult>(ctx, "graphs", "the page-plans emitter");
        const pagePlans = await compilePagePlans({ graphs: modelGraphs, outputDir: ctx.outDir });
        for (const warning of pagePlans.warnings) ctx.warn(`page template warning: ${warning}`);
        ctx.shared.pagePlans = pagePlans.written;
        return {};
    },
};

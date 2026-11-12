import type { Indexer } from "@starches/contracts";

import { assetFunctions } from "../assets";
import { compilePagePlans } from "../page-plans";
import type { GraphsResult } from "./graphs";
import { sharedResult } from "@starches/contracts/node";

/** Compiles the page templates into plans and leaves the written graph ids in `ctx.shared.pagePlans`. */
export const pagePlansEmitter: Indexer = {
    name: "page-plans",
    formatVersion: 1,
    configSchema: {},
    requires: [],
    async build(_entries, ctx) {
        const { modelGraphs } = sharedResult<GraphsResult>(ctx, "graphs", "the page-plans emitter");
        const pagePlans = await compilePagePlans({ graphs: modelGraphs, outputDir: ctx.outDir, pages: assetFunctions.config?.pages });
        for (const warning of pagePlans.warnings) ctx.warn(`page template warning: ${warning}`);
        ctx.shared.pagePlans = pagePlans.written;
        return {};
    },
};

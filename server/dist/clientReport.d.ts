/**
 * Anonymous notes that a screen broke on somebody's phone: the kind of failure, the tab, the app's version, the error's
 * short text and the kind of phone and browser. No names, ids or addresses are kept. Read with the voice diagnostics key
 * (GET /livekit/diag?key=…, field `clientReports`).
 */
import type { Request, Response } from 'express';
export declare function takeClientReport(req: Request, res: Response): Promise<void>;
export declare function clientReports(hours: number): Promise<import("postgres").RowList<import("postgres").Row[]>>;
//# sourceMappingURL=clientReport.d.ts.map
type Sock = {
    on: (event: any, fn: (...a: any[]) => void) => void;
    emit: (event: any, ...a: any[]) => void;
    data: any;
};
export declare function registerNewYearHandlers(socket: Sock, deps: {
    ok: (data: unknown) => unknown;
    err: (message: string) => unknown;
}): void;
export {};
//# sourceMappingURL=newYearSocket.d.ts.map
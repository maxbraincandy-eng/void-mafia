/**
 * "Who is in my room?" for the quick panel. Classic mafia rooms are looked up properly (seat, alive/dead,
 * spectator). Every other game keeps its table in its own service, but every one of them puts its people in a
 * socket.io room named `<game>:<id>` (watchers in `<game>:<id>:w`), so for those the answer is "everyone whose socket
 * is in the same game room as the moderator" — generic, no per-game code.
 */
import type { Server, Socket } from 'socket.io';
export interface RoomPeople {
    kind: 'classic' | 'table';
    label: string;
    profileIds: string[];
    tags: Record<string, string>;
}
export declare function collectRoomPeople(io: Pick<Server, 'sockets'>, socket: Pick<Socket, 'rooms' | 'id'> & {
    data: any;
}): RoomPeople | null;
//# sourceMappingURL=modQuickRoom.d.ts.map
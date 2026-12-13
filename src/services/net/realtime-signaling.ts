/**
 * `services/net/realtime-signaling` — WebRTC signalling over a Supabase Realtime broadcast room
 * named `lobby:<id>`. Broadcast messages are not stored. The room name is not a secret (a lobby id
 * is only ever sent to its members), and a forged signal can at worst fail a connection: the data
 * channel carries only input frames, and a desync check ends a run whose peers disagree.
 */

import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { isSignalPayload, type SignalMessage, type SignalingChannel } from "./signaling";
import { Emitter, type PeerId } from "./peer-transport";

const EVENT = "signal";

export function openRealtimeSignaling(
  sb: SupabaseClient,
  lobbyId: string,
  localId: PeerId,
): SignalingChannel {
  const inbox = new Emitter<[SignalMessage]>();
  const channel: RealtimeChannel = sb.channel(`lobby:${lobbyId}`, {
    config: { broadcast: { self: false, ack: false } },
  });
  let ready = false;
  const backlog: SignalMessage[] = [];

  channel
    .on("broadcast", { event: EVENT }, ({ payload }) => {
      const m = payload as Partial<SignalMessage> | null;
      if (m === null || typeof m !== "object" || typeof m.from !== "string") return;
      if (m.from === localId) return;
      if (m.to !== null && m.to !== undefined && m.to !== localId) return;
      if (!isSignalPayload(m.payload)) return;
      inbox.emit({ from: m.from, to: m.to ?? null, payload: m.payload });
    })
    .subscribe((status) => {
      if (status !== "SUBSCRIBED") return;
      ready = true;
      for (const m of backlog.splice(0))
        void channel.send({ type: "broadcast", event: EVENT, payload: m });
    });

  return {
    localId,
    send(to, payload) {
      const message: SignalMessage = { from: localId, to, payload };
      if (!ready) {
        backlog.push(message);
        return;
      }
      void channel.send({ type: "broadcast", event: EVENT, payload: message });
    },
    onMessage: (l) => inbox.on(l),
    close() {
      inbox.clear();
      void sb.removeChannel(channel);
    },
  };
}

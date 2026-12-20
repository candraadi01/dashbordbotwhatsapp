import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { BotInstanceRow } from "@/types";

const BOT_INSTANCE_ID = "cakstore-main";
export const BOT_HEARTBEAT_TIMEOUT_SECONDS = 90;

export function useBotHeartbeat(channelName: string) {
  const [bot, setBot] = useState<BotInstanceRow | null>(null);
  const [now, setNow] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let requestId = 0;

    async function refresh() {
      const id = ++requestId;
      const { data, error } = await supabase
        .from("bot_instances")
        .select("*")
        .eq("id", BOT_INSTANCE_ID)
        .maybeSingle();

      if (!active || id !== requestId) return;
      setError(error?.message ?? null);
      setBot(data);
      setNow(Date.now());
    }

    const channel = supabase
      .channel(channelName)
      .on("postgres_changes", { event: "*", schema: "public", table: "bot_instances" }, (payload) => {
        const row = payload.eventType === "DELETE" ? payload.old : payload.new;
        if (row.id === BOT_INSTANCE_ID) void refresh();
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void refresh();
      });

    void refresh();
    const timer = window.setInterval(() => {
      setNow(Date.now());
      void refresh();
    }, 15_000);

    return () => {
      active = false;
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [channelName]);

  const ageMs = bot ? Math.max(0, now - new Date(bot.last_seen).getTime()) : null;
  const online = bot?.status === "online" && ageMs !== null && ageMs < BOT_HEARTBEAT_TIMEOUT_SECONDS * 1000;

  return { bot, online, error, heartbeatAge: ageMs === null ? null : Math.floor(ageMs / 1000) };
}

import type { RoomStore } from "@trestel/db/rooms";

const sweepIntervalMs = 3_000;
const roomsPerSweep = 20;

export function startRoomExpirySweep(rooms: RoomStore, reportFailure: () => void) {
  let pending: Promise<void> | undefined;
  let stopped = false;
  async function sweep() {
    for (let count = 0; count < roomsPerSweep && !stopped; count += 1) {
      if (!(await rooms.expireNext())) break;
    }
  }
  function tick() {
    if (pending) return;
    pending = sweep()
      .catch(reportFailure)
      .finally(() => {
        pending = undefined;
      });
  }

  const interval = setInterval(tick, sweepIntervalMs);
  interval.unref();
  tick();
  return async function stop() {
    stopped = true;
    clearInterval(interval);
    await pending;
  };
}

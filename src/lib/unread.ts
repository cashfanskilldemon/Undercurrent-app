import { useSyncExternalStore } from 'react';

/** 通知与私信未读数：页面拉取后写入，左导航角标订阅，避免多层传参 */
let notifCount = 0;
let dmCount = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

export function setUnreadCount(n: number) {
  if (notifCount === n) return;
  notifCount = n;
  emit();
}

export function setDmUnreadCount(n: number) {
  if (dmCount === n) return;
  dmCount = n;
  emit();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useUnreadCount() {
  return useSyncExternalStore(subscribe, () => notifCount, () => notifCount);
}

export function useDmUnreadCount() {
  return useSyncExternalStore(subscribe, () => dmCount, () => dmCount);
}

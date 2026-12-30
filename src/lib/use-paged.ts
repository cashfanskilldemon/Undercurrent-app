import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { api } from './api';
import { useRefreshSeq } from './refresh';
import type { Paged } from './types';

type Query = Record<string, string | number | boolean | null | undefined>;

/**
 * 分页列表：切筛选条件自动回到第 1 页，支持下拉刷新与触底加载
 * key 用 JSON 序列化，避免对象字面量每次浅比较不等造成死循环
 */
export function usePaged<T>(path: string, query: Query = {}, size = 10) {
  const key = JSON.stringify(query);
  const [items, setItems] = useState<T[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const alive = useRef(true);
  const seq = useRef(0);
  const refreshSeq = useRefreshSeq();
  const lastRefreshSeq = useRef(refreshSeq);

  const fetchPage = useCallback(
    async (targetPage: number, mode: 'first' | 'more' | 'refresh') => {
      const mySeq = ++seq.current;
      if (mode === 'more') setLoadingMore(true);
      else if (mode === 'refresh') setRefreshing(true);
      else setLoading(true);

      try {
        const data = await api.get<Paged<T>>(path, { ...JSON.parse(key), page: targetPage, size });
        if (!alive.current || mySeq !== seq.current) return;
        setItems((prev) => (mode === 'more' ? [...prev, ...data.list] : data.list));
        setPage(data.page ?? targetPage);
        setHasMore(Boolean(data.hasMore));
        setError(null);
      } catch (e) {
        if (!alive.current || mySeq !== seq.current) return;
        setError(e instanceof Error ? e.message : '加载失败');
        if (mode !== 'more') setItems([]);
      } finally {
        if (alive.current && mySeq === seq.current) {
          setLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    [path, key, size],
  );

  useEffect(() => {
    alive.current = true;
    setHasMore(true);
    fetchPage(1, 'first');
    return () => {
      alive.current = false;
    };
  }, [fetchPage]);

  // 发帖/上传等全局 bumpRefresh 触发时，所有挂载中的分页列表立刻无感拉最新第一页
  useEffect(() => {
    if (refreshSeq === lastRefreshSeq.current) return;
    lastRefreshSeq.current = refreshSeq;
    fetchPage(1, 'refresh');
  }, [refreshSeq, fetchPage]);

  const loadMore = useCallback(() => {
    if (loading || loadingMore || refreshing || !hasMore) return;
    fetchPage(page + 1, 'more');
  }, [fetchPage, page, hasMore, loading, loadingMore, refreshing]);

  const refresh = useCallback(() => fetchPage(1, 'refresh'), [fetchPage]);

  const patchItem = useCallback((id: number, updater: (item: T) => T) => {
    setItems((prev) => prev.map((it) => ((it as unknown as { id: number }).id === id ? updater(it) : it)));
  }, []);

  return useMemo(
    () => ({ items, loading, loadingMore, refreshing, error, hasMore, loadMore, refresh, patchItem, setItems }),
    [items, loading, loadingMore, refreshing, error, hasMore, loadMore, refresh, patchItem],
  );
}

const SHARED_CACHE = new Map<string, { data: unknown; expiresAt: number }>();
const SHARED_INFLIGHT = new Map<string, Promise<unknown>>();
const SHARED_TTL_MS: Record<string, number> = {
  '/api/meta': 5 * 60_000,
};

/** 一次性资源（meta / 详情 / 主页）：支持静默刷新、订阅全局 bumpRefresh 与共享路径 TTL/并发去重缓存 */
export function useResource<T>(path: string | null, opts?: { refreshOnBump?: boolean }) {
  const initialCached = path && SHARED_TTL_MS[path]
    ? (() => {
        const hit = SHARED_CACHE.get(path);
        return hit && hit.expiresAt > Date.now() ? (hit.data as T) : null;
      })()
    : null;
  const [data, setData] = useState<T | null>(initialCached);
  const [loading, setLoading] = useState(Boolean(path) && initialCached == null);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  const seq = useRef(0);
  const refreshSeq = useRefreshSeq();
  const lastRefreshSeq = useRef(refreshSeq);
  const refreshOnBump = Boolean(opts?.refreshOnBump);

  const reload = useCallback(
    async (silent = false) => {
      if (!path) return;
      const ttl = SHARED_TTL_MS[path];
      if (!silent && ttl) {
        const hit = SHARED_CACHE.get(path);
        if (hit && hit.expiresAt > Date.now()) {
          setData(hit.data as T);
          setError(null);
          setLoading(false);
          return;
        }
      }
      const mySeq = ++seq.current;
      if (!silent) setLoading(true);
      try {
        let reqPromise: Promise<unknown> | undefined = ttl ? SHARED_INFLIGHT.get(path) : undefined;
        if (!reqPromise) {
          reqPromise = api.get<T>(path).then((val) => {
            if (ttl) SHARED_CACHE.set(path, { data: val, expiresAt: Date.now() + ttl });
            return val;
          }).finally(() => {
            if (ttl) SHARED_INFLIGHT.delete(path);
          });
          if (ttl) SHARED_INFLIGHT.set(path, reqPromise);
        }
        const res = (await reqPromise) as T;
        if (alive.current && mySeq === seq.current) {
          setData(res);
          setError(null);
        }
      } catch (e) {
        if (alive.current && mySeq === seq.current && !silent) {
          setError(e instanceof Error ? e.message : '加载失败');
        }
      } finally {
        if (alive.current && mySeq === seq.current && !silent) setLoading(false);
      }
    },
    [path],
  );

  useEffect(() => {
    alive.current = true;
    reload();
    return () => {
      alive.current = false;
    };
  }, [reload]);

  useEffect(() => {
    if (refreshSeq === lastRefreshSeq.current) return;
    lastRefreshSeq.current = refreshSeq;
    if (refreshOnBump) reload(true);
  }, [refreshSeq, refreshOnBump, reload]);

  return useMemo(
    () => ({ data, loading, error, reload, setData }),
    [data, loading, error, reload],
  );
}

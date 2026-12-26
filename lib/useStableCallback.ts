"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * A callback whose reference never changes but which runs the latest `fn`
 * on every call. For event handlers passed to child components wrapped in
 * `memo` (e.g. message rows): the children are not re-rendered every time
 * the parent renders. Call it only in event handlers,
 * not during render.
 */
export function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  useLayoutEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args: A) => ref.current(...args), []);
}

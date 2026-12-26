"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * Başvurusu hiç değişmeyen ama her çağrıda en güncel `fn`'i çalıştıran
 * geri çağırım. `memo` ile sarılı alt bileşenlere (ör. mesaj satırları)
 * verilen olay işleyicileri için: üst bileşen her render olduğunda alt
 * bileşenler yeniden çizilmez. Yalnızca olay işleyicilerinde çağırın,
 * render sırasında değil.
 */
export function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  useLayoutEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args: A) => ref.current(...args), []);
}

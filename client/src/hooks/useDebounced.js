/*
 * client/src/hooks/useDebounced.js - value that settles after `delay` ms.
 */
import { useEffect, useState } from 'react';

export default function useDebounced(value, delay = 300) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return settled;
}

import { useEffect, useRef } from 'react';

// Pass a value that changes when new content appears (e.g. after loading) to watch it too.
// Adds 'is-in' to every .lp-reveal inside the returned ref once it scrolls into view.
export default function useReveal(watch) {
  const ref = useRef(null);
  useEffect(() => {
    const items = ref.current?.querySelectorAll('.lp-reveal') || [];
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      items.forEach(item => item.classList.add('is-in'));
      return undefined;
    }
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('is-in'); observer.unobserve(entry.target); }
    }), { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });
    items.forEach(item => observer.observe(item));
    return () => observer.disconnect();
  }, [watch]);
  return ref;
}

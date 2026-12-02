'use client';

import Image from 'next/image';
import { motion } from 'motion/react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { direction, type ShellLanguage } from '../../lib/shell/routes';
import { Button } from '../ui/button';
import { easeOut, useReducedMotion } from '../ui/motion';
import { placeBubble, spotlightFor, type Spotlight } from './placement';
import { tourCopy, tours, type TourId, type TourStep } from './steps';

function findTarget(step: TourStep) {
  for (const element of document.querySelectorAll<HTMLElement>('*[data-tour="' + step.target + '"]')) {
    if (element.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false) continue;
    const rect = element.getBoundingClientRect();
    const { display, visibility, opacity } = getComputedStyle(element);
    if (rect.width && rect.height && display !== 'none' && visibility !== 'hidden' && visibility !== 'collapse'
      && opacity !== '0' && !element.closest('*[hidden]')) return element;
  }
  return null;
}

function guideReaction(reaction: TourStep['reaction'], sign: number, reduced: boolean) {
  if (reduced) return { opacity: [0.55, 1] };
  switch (reaction) {
    case 'slide': return { x: [sign * -16, 0], opacity: [0.55, 1] };
    case 'wave': return { rotate: [sign * -12, sign * 9, 0], opacity: [0.55, 1] };
    case 'bounce': return { y: [0, -9, 0], opacity: [0.65, 1] };
    case 'point': return { x: [0, sign * 7, 0], rotate: [0, sign * 7, 0] };
  }
}

type Frame = {
  spot: Spotlight;
  placement: ReturnType<typeof placeBubble>;
  available: TourStep[];
  step: TourStep;
};

export function GuidedTour({ id, lang, onClose }: { id: TourId; lang: ShellLanguage; onClose: () => void }) {
  const { steps, character } = tours[id];
  const [requested, setRequested] = useState(0);
  const [frame, setFrame] = useState<Frame>();
  const root = useRef<HTMLDivElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const reduced = useReducedMotion();
  const rtl = lang === 'ar';
  const sign = rtl ? -1 : 1;
  const titleId = useId();
  const step = frame?.step;

  useLayoutEffect(() => {
    const before = document.activeElement;
    const background = [...document.body.children].filter((node): node is HTMLElement =>
      node instanceof HTMLElement && node !== root.current && !node.hasAttribute('inert'));
    background.forEach((node) => { node.inert = true; });
    root.current?.focus({ preventScroll: true });
    const containFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) {
        (heading.current ?? root.current)?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('focusin', containFocus);
    return () => {
      document.removeEventListener('focusin', containFocus);
      background.forEach((node) => { node.inert = false; });
      const restore = before instanceof HTMLElement && before.isConnected && before !== document.body
        ? before : document.getElementById('content');
      restore?.focus({ preventScroll: true });
    };
  }, []);

  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  useEffect(() => {
    let handle: number;
    let lastTarget: HTMLElement | null = null;
    let lastFrame: Frame | undefined;
    let viewport = { width: window.innerWidth, height: window.innerHeight };
    let candidates: { step: TourStep; element: HTMLElement }[] = [];
    let dirty = true;
    let focusTarget = true;
    const invalidate = () => { dirty = true; };
    const resize = () => {
      viewport = { width: window.innerWidth, height: window.innerHeight };
      focusTarget = true;
      invalidate();
    };
    const changes = new MutationObserver((records) => {
      if (records.some(({ target, attributeName }) => !root.current?.contains(target)
        && attributeName !== 'inert')) invalidate();
    });
    changes.observe(document.body, { subtree: true, childList: true, attributes: true });
    window.addEventListener('resize', resize);

    function measure() {
      if (dirty) {
        candidates = steps.flatMap((step) => {
          const element = findTarget(step);
          return element ? [{ step, element }] : [];
        });
        dirty = false;
      }
      const current = candidates.find(({ step }) => steps.indexOf(step) >= requested) ?? candidates.at(-1);
      if (!current) {
        onClose();
        return;
      }
      if (focusTarget || lastTarget !== current.element) {
        focusTarget = false;
        lastTarget = current.element;
        const rect = current.element.getBoundingClientRect();
        const nav = document.querySelector('.patient-nav.sticky');
        const bottom = nav && !nav.contains(current.element) ? nav.getBoundingClientRect().top : viewport.height;
        if (rect.top < 4 || rect.bottom > bottom - 4) {
          current.element.scrollIntoView?.({ block: 'center', inline: 'nearest', behavior: 'instant' });
        }
      }
      const rect = current.element.getBoundingClientRect();
      if (!rect.width || !rect.height || getComputedStyle(current.element).visibility === 'hidden') {
        invalidate();
      }
      // Read the active rect each frame while open. This also tracks sticky
      // elements and movement due to scroll, font loading, and transforms.
      const spot = spotlightFor(rect, viewport.width, viewport.height);
      const width = bubble.current?.offsetWidth || Math.min(392, viewport.width - 24);
      const height = bubble.current?.offsetHeight || 240;
      const placement = placeBubble(spot, viewport, { width, height }, rtl);
      const available = candidates.map(({ step }) => step);
      if (!lastFrame || lastFrame.step !== current.step || available.length !== lastFrame.available.length
        || available.some((step, index) => step !== lastFrame?.available[index])
        || Object.keys(spot).some((key) => spot[key as keyof Spotlight] !== lastFrame?.spot[key as keyof Spotlight])
        || Object.entries(placement).some(([key, value]) => value !== lastFrame?.placement[key as keyof typeof placement])) {
        lastFrame = { step: current.step, available, spot, placement };
        setFrame(lastFrame);
      }
      handle = requestAnimationFrame(measure);
    }

    handle = requestAnimationFrame(measure);
    return () => {
      cancelAnimationFrame(handle);
      changes.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [steps, requested, rtl, onClose]);

  const index = step ? frame.available.indexOf(step) : -1;
  const next = index < 0 ? undefined : frame?.available[index + 1];
  const back = index < 0 ? undefined : frame?.available[index - 1];
  function move(to: TourStep | undefined) {
    if (to) setRequested(steps.indexOf(to));
  }
  function advance() {
    if (next) move(next);
    else if (step) onClose();
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        if ((event.key === 'ArrowRight') !== rtl) {
          if (next) setRequested(steps.indexOf(next));
          else if (step) onClose();
        } else if (back) setRequested(steps.indexOf(back));
      } else if (event.key === 'Tab') {
        const controls = [...(bubble.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
        const first = controls[0];
        const last = controls.at(-1);
        if (!first || !last) {
          event.preventDefault();
          return;
        }
        const active = document.activeElement;
        if ((event.shiftKey && (active === first || !controls.includes(active as HTMLButtonElement)))
          || (!event.shiftKey && active === last)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [back, next, onClose, rtl, step, steps]);

  const copy = tourCopy[lang];
  const digits = new Intl.NumberFormat(lang, { numberingSystem: rtl ? 'arab' : 'latn' });
  return createPortal(
    <div ref={root} tabIndex={-1} dir={direction(lang)} className="tour-overlay" role="dialog"
      aria-modal="true" aria-labelledby={step ? titleId : undefined}
      aria-describedby={step ? titleId + '-description' : undefined}
      onClick={(event) => { if (!(event.target as Element).closest('button')) advance(); }}>
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{step?.[lang].join('. ')}</p>
      {frame && step && <>
        <motion.div aria-hidden="true" data-tour-highlight={step.target} className="tour-spotlight"
          initial={{ ...frame.spot, opacity: 0 }}
          animate={{ ...frame.spot, opacity: 1 }}
          transition={{ duration: reduced ? 0 : 0.26, ease: easeOut, opacity: { duration: 0.15 } }} />
        <div ref={bubble} className="tour-position" data-side={frame.placement.side}
          style={{ insetInlineStart: frame.placement.inline, insetBlockStart: frame.placement.block }}>
          <motion.div key={step.target} className="tour-bubble"
            data-guide-end={frame.placement.side === 'below' && frame.placement.arrow < 88 ? '' : undefined}
            initial={{ opacity: 0.55, scale: reduced ? 1 : 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={reduced ? { duration: 0.15 } : {
              opacity: { duration: 0.18 }, scale: { type: 'spring', duration: 0.29, bounce: 0.24 },
            }}>
            <span className="tour-arrow" aria-hidden="true" style={
              frame.placement.side === 'above' || frame.placement.side === 'below'
                ? { insetInlineStart: frame.placement.arrow - 7 } : { insetBlockStart: frame.placement.arrow - 7 }
            } />
            <motion.div className="tour-character" data-motion={reduced ? 'fade' : step.reaction}
              animate={guideReaction(step.reaction, frame.placement.side === 'inline-end' && step.reaction === 'point' ? -sign : sign, reduced)}
              transition={{ duration: reduced ? 0.15 : 0.3, ease: easeOut }}>
              <Image src={'/tour/' + character + '.png'} alt="" width={60} height={60} unoptimized />
              <Image className="tour-object" src={'/tour/' + step.object + '.png'} alt="" width={28} height={28} unoptimized />
            </motion.div>
            <div className="tour-bubble-content">
              <div className="tour-heading">
                <h2 ref={heading} id={titleId} tabIndex={-1} className="text-section font-semibold focus:outline-none">{step[lang][0]}</h2>
                <p className="board-figures text-ui font-semibold text-muted-ink">{copy.progress(digits.format(index + 1), digits.format(frame.available.length))}</p>
              </div>
              <p id={titleId + '-description'} className="mt-3 text-body text-ink">{step[lang][1]}</p>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                <Button variant="outline" className="border-transparent bg-transparent px-3 text-body text-muted-ink hover:text-ink" onClick={onClose}>{copy.skip}</Button>
                <div className="ms-auto flex gap-2">
                  <Button variant="outline" className="px-4 text-body" disabled={!back} onClick={() => move(back)}>{copy.back}</Button>
                  <Button className="px-4 text-body" onClick={advance}>{next ? copy.next : copy.done}</Button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </>}
    </div>, document.body,
  );
}

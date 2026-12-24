/**
 * framer-motion 11 does not stop an animation when its element is removed. A `repeat: Infinity` one (the sign-in splash, a
 * «your turn» pulse) therefore keeps a 60-frames-a-second loop running for the rest of the session: every other animation
 * on the page is restyled on every frame, and taps wait behind it. Stop those loops as the element goes.
 */
import { VisualElement } from 'framer-motion';

type Value = { animation?: { options?: { repeat?: number }; cancel?(): void }; stop(): void };
type Element_ = { values: Map<string, Value>; props: { style?: Record<string, unknown> } };

const proto = (VisualElement as unknown as { prototype: { unmount(this: Element_): void; __vmLoops?: true } }).prototype;
if (!proto.__vmLoops) {
  proto.__vmLoops = true;
  const unmount = proto.unmount;
  proto.unmount = function (this: Element_) {
    // a motion value handed in through `style` belongs to the caller, who may still be showing it elsewhere
    this.values.forEach((v, key) => {
      if (v.animation?.options?.repeat !== Infinity || this.props.style?.[key] === v) return;
      // cancel first: stop() alone, on an animation the browser runs, starts a new endless one to «sample» where it was
      v.animation.cancel?.();
      v.stop();
    });
    unmount.call(this);
  };
}

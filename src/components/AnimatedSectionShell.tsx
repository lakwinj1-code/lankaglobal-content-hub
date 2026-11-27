import React, { useRef } from 'react';
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';

export interface AnimatedSectionShellProps {
  id?: string;
  imageSrc: string;
  sectionClassName?: string;
  innerClassName?: string;
  rotateRange?: [number, number];
  yRange?: [number, number];
  peakOpacity?: number;
  blurClassName?: string;
  accentPosition?: 'left' | 'right' | 'center';
  children: React.ReactNode;
}

export const AnimatedSectionShell: React.FC<AnimatedSectionShellProps> = ({
  id,
  imageSrc,
  sectionClassName = 'py-20 px-4 md:px-8 border-t border-slate-800/80',
  innerClassName = 'max-w-7xl mx-auto',
  rotateRange = [-4.2, 4.8],
  yRange = [-56, 64],
  peakOpacity = 0.44,
  blurClassName = 'blur-[2.5px]',
  accentPosition = 'center',
  children,
}) => {
  const sectionRef = useRef<HTMLElement>(null);
  const shouldReduceMotion = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start end', 'end start'],
  });

  const smoothScroll = useSpring(scrollYProgress, {
    stiffness: 80,
    damping: 26,
    mass: 0.45,
  });

  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const smoothPointerX = useSpring(pointerX, { stiffness: 65, damping: 24 });
  const smoothPointerY = useSpring(pointerY, { stiffness: 65, damping: 24 });

  // Compositor-only scroll transforms
  const scrollY = useTransform(smoothScroll, [0, 1], yRange);
  const scrollRotate = useTransform(smoothScroll, [0, 1], rotateRange);
  const scrollScale = useTransform(
    smoothScroll,
    [0, 0.5, 1],
    [1.15, 1.24, 1.16]
  );
  const effectivePeak = Math.max(peakOpacity, 0.44);
  const backdropOpacity = useTransform(
    smoothScroll,
    [0, 0.22, 0.5, 0.78, 1],
    [
      effectivePeak * 0.52,
      effectivePeak * 0.92,
      effectivePeak,
      effectivePeak * 0.92,
      effectivePeak * 0.52,
    ]
  );

  // Counter-rotating ambient cyan/indigo light aura
  const auraRotate = useTransform(
    smoothScroll,
    [0, 1],
    [rotateRange[1] * 1.4, rotateRange[0] * 1.4]
  );
  const auraY = useTransform(smoothScroll, [0, 1], [32, -32]);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (shouldReduceMotion || !sectionRef.current) return;
    const rect = sectionRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const normX = (e.clientX - rect.left) / rect.width - 0.5;
    const normY = (e.clientY - rect.top) / rect.height - 0.5;
    pointerX.set(normX * 14);
    pointerY.set(normY * 12);
  };

  const handleMouseLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  const auraGradient =
    accentPosition === 'left'
      ? 'bg-[radial-gradient(circle_at_24%_42%,rgba(6,182,212,0.28),transparent_54%),radial-gradient(circle_at_78%_58%,rgba(79,70,229,0.26),transparent_58%)]'
      : accentPosition === 'right'
        ? 'bg-[radial-gradient(circle_at_76%_36%,rgba(6,182,212,0.28),transparent_54%),radial-gradient(circle_at_24%_64%,rgba(79,70,229,0.26),transparent_58%)]'
        : 'bg-[radial-gradient(circle_at_35%_30%,rgba(6,182,212,0.26),transparent_54%),radial-gradient(circle_at_68%_70%,rgba(79,70,229,0.28),transparent_58%)]';

  return (
    <section
      id={id}
      ref={sectionRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`relative w-full overflow-hidden ${sectionClassName}`}
    >
      {/* Subtle Blurred & Theme-Matched Cinema Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
      >
        <div className="absolute inset-0 [mask-image:radial-gradient(ellipse_98%_92%_at_50%_50%,black_42%,rgba(0,0,0,0.72)_76%,transparent_100%)]">
          <motion.div
            style={
              shouldReduceMotion
                ? { opacity: effectivePeak * 0.9, scale: 1.15 }
                : {
                    y: scrollY,
                    rotate: scrollRotate,
                    scale: scrollScale,
                    opacity: backdropOpacity,
                    x: smoothPointerX,
                  }
            }
            className="absolute -inset-16 will-change-transform"
          >
            <motion.div
              style={shouldReduceMotion ? undefined : { y: smoothPointerY }}
              className="w-full h-full will-change-transform"
            >
              <img
                src={imageSrc}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                className={`w-full h-full object-cover object-center ${blurClassName} contrast-125 brightness-105 saturate-[0.22]`}
              />
            </motion.div>
          </motion.div>

          {/* Cyan / Indigo Theme Color Harmonization */}
          <motion.div
            style={
              shouldReduceMotion
                ? undefined
                : {
                    rotate: auraRotate,
                    y: auraY,
                  }
            }
            className={`absolute -inset-16 ${auraGradient} mix-blend-screen will-change-transform`}
          />
          <div className="absolute inset-0 bg-gradient-to-br from-[#06182c]/45 via-[#060911]/20 to-[#181345]/45 mix-blend-color" />
        </div>

        {/* Balanced Edge Blending & Contrast Protection */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#060911]/68 via-[#060911]/28 to-[#060911]/74" />
        <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-[#060911] to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#060911] to-transparent" />
      </div>

      {/* Foreground Section Content */}
      <div className={`relative z-10 ${innerClassName}`}>{children}</div>
    </section>
  );
};

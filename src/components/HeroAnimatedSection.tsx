import React, { useRef } from 'react';
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';

interface HeroAnimatedSectionProps {
  children: React.ReactNode;
}

const HERO_BACKDROP_IMAGE =
  '/assets/aistudio/pexels-gioele-fazzeri-2735282-5627838_6b2cf12a.jpg';

export const HeroAnimatedSection: React.FC<HeroAnimatedSectionProps> = ({
  children,
}) => {
  const sectionRef = useRef<HTMLElement>(null);
  const shouldReduceMotion = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end start'],
  });

  const smoothScroll = useSpring(scrollYProgress, {
    stiffness: 85,
    damping: 26,
    mass: 0.45,
  });

  // Subtle interactive pointer parallax (desktop)
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const smoothPointerX = useSpring(pointerX, { stiffness: 70, damping: 24 });
  const smoothPointerY = useSpring(pointerY, { stiffness: 70, damping: 24 });

  // Scroll-driven transforms (compositor-only properties)
  const scrollYShift = useTransform(smoothScroll, [0, 1], [0, 110]);
  const scrollRotate = useTransform(smoothScroll, [0, 1], [-2.2, 6.5]);
  const scrollScale = useTransform(smoothScroll, [0, 1], [1.18, 1.3]);
  const backdropOpacity = useTransform(
    smoothScroll,
    [0, 0.7, 1],
    [0.52, 0.36, 0.18]
  );

  // Secondary counter-rotating theme light aura for layered optical depth
  const auraRotate = useTransform(smoothScroll, [0, 1], [3, -8]);
  const auraY = useTransform(smoothScroll, [0, 1], [-24, 68]);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (shouldReduceMotion || !sectionRef.current) return;
    const rect = sectionRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const normX = (e.clientX - rect.left) / rect.width - 0.5;
    const normY = (e.clientY - rect.top) / rect.height - 0.5;
    pointerX.set(normX * 18);
    pointerY.set(normY * 14);
  };

  const handleMouseLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  // Foreground multi-plane subtle parallax & fade on scroll
  const fgScrollY = useTransform(smoothScroll, [0, 1], [0, -22]);

  return (
    <section
      ref={sectionRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative w-full overflow-hidden pt-10 pb-16 md:pt-16 md:pb-24 px-4 md:px-8 text-left"
    >
      {/* Atmospheric Cinema Backdrop Layer — softly blurred & theme-blended */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
      >
        {/* Wide radial vignette mask so image shows clearly across hero and dissolves smoothly at edges */}
        <div className="absolute inset-0 [mask-image:radial-gradient(ellipse_98%_92%_at_58%_45%,black_45%,rgba(0,0,0,0.72)_76%,transparent_100%)]">
          {/* Primary Cinema Photograph Layer with Scroll Rotate + Parallax + Pointer Depth */}
          <motion.div
            style={
              shouldReduceMotion
                ? { opacity: 0.46, scale: 1.15 }
                : {
                    y: scrollYShift,
                    rotate: scrollRotate,
                    scale: scrollScale,
                    opacity: backdropOpacity,
                    x: smoothPointerX,
                  }
            }
            className="absolute -inset-12 will-change-transform"
          >
            <motion.div
              style={shouldReduceMotion ? undefined : { y: smoothPointerY }}
              className="w-full h-full will-change-transform"
            >
              <img
                src={HERO_BACKDROP_IMAGE}
                alt=""
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center blur-[2.5px] contrast-125 brightness-105 saturate-[0.22]"
              />
            </motion.div>
          </motion.div>

          {/* Theme Color Grading Overlay (harmonizes photography into #06b6d4 / #4f46e5 dark cinema palette) */}
          <motion.div
            style={
              shouldReduceMotion
                ? undefined
                : {
                    rotate: auraRotate,
                    y: auraY,
                  }
            }
            className="absolute -inset-16 bg-[radial-gradient(circle_at_28%_28%,rgba(6,182,212,0.28),transparent_54%),radial-gradient(circle_at_74%_56%,rgba(79,70,229,0.28),transparent_58%)] mix-blend-screen will-change-transform"
          />
          <div className="absolute inset-0 bg-gradient-to-tr from-[#06182c]/45 via-[#060911]/20 to-[#181345]/45 mix-blend-color" />
        </div>

        {/* Left-weighted Contrast Scrims — keeps right backdrop expressive while ensuring crisp left-column legibility */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#060911]/82 via-[#060911]/40 to-[#060911]/25" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#060911]/58 via-[#060911]/18 to-[#060911]/90" />
        <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-[#060911] to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#060911] via-[#060911]/75 to-transparent" />
      </div>

      {/* Asymmetric Side-Aligned Hero Content Container (div:nth-of-type(2)) */}
      <motion.div
        style={shouldReduceMotion ? undefined : { y: fgScrollY }}
        className="relative z-10 max-w-7xl mx-auto will-change-transform"
      >
        {children}
      </motion.div>
    </section>
  );
};

"use client";

import React from "react";
import { motion } from "framer-motion";
import { DotGlobeHero } from "@/components/ui/globe-hero";
import { ArrowRight, Maximize } from "lucide-react";

interface WelcomePageProps {
  onEnterFullscreen: () => void;
  onSkip: () => void;
}

export default function WelcomePage({ onEnterFullscreen, onSkip }: WelcomePageProps) {
  return (
    <DotGlobeHero
      rotationSpeed={0.004}
      className="bg-gradient-to-br from-background via-background/95 to-muted/10 relative overflow-hidden"
    >
      <div className="absolute inset-0 bg-gradient-to-t from-background/50 via-transparent to-background/30" />
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-primary/5 rounded-full blur-3xl animate-pulse" />
      <div className="absolute bottom-1/4 right-1/4 w-64 h-64 bg-primary/3 rounded-full blur-3xl animate-pulse" />

      <div className="relative z-10 text-center space-y-12 max-w-5xl mx-auto px-6 py-12">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8 }}
          className="space-y-8"
        >
          {/* Badge */}
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="relative inline-flex items-center gap-3 px-6 py-3 rounded-full border backdrop-blur-xl shadow-2xl"
            style={{ background: 'linear-gradient(to right, #FE8E1133, #FE8E1118, #FE8E1133)', borderColor: '#FE8E114d' }}
          >
            <div className="absolute inset-0 rounded-full animate-pulse" style={{ background: 'linear-gradient(to right, #FE8E1118, transparent, #FE8E1118)' }} />
            <div className="w-2 h-2 rounded-full animate-ping" style={{ background: '#FE8E11' }} />
            <span className="relative z-10 text-sm font-bold tracking-wider uppercase" style={{ color: '#FE8E11' }}>AI-POWERED CONTROL TOWER</span>
            <div className="w-2 h-2 rounded-full animate-ping" style={{ background: '#FE8E11', animationDelay: '500ms' }} />
          </motion.div>

          {/* Heading */}
          <div className="space-y-2">
            <motion.h1
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 1, delay: 0.3 }}
              className="font-black tracking-tighter leading-[0.85] select-none"
              style={{ fontFamily: 'Inter, system-ui, sans-serif' }}
            >
              <span className="block font-light text-foreground/60 mb-1" style={{ fontSize: 'clamp(1.25rem, 3vw, 2.5rem)' }}>
                Welcome to
              </span>
              <span className="block relative" style={{ fontSize: 'clamp(3rem, 8vw, 7rem)' }}>
                <span
                  className="font-black relative z-10"
                  style={{
                    background: 'linear-gradient(to bottom right, #FE8E11, #F4A854, #FE8E11)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    filter: 'drop-shadow(0 0 40px #FE8E1140)',
                  }}
                >
                  TigerSight
                </span>
                <div
                  className="absolute inset-0 font-black blur-2xl opacity-40 scale-110 pointer-events-none"
                  style={{ fontFamily: 'Inter, system-ui, sans-serif', color: '#FE8E11', fontSize: 'inherit' }}
                  aria-hidden="true"
                >
                  TigerSight
                </div>
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: "100%" }}
                  transition={{ duration: 1.5, delay: 1.2, ease: "easeOut" }}
                  className="absolute -bottom-4 left-0 h-2 rounded-full"
                  style={{ background: 'linear-gradient(to right, #FE8E11, #FE8E11aa, transparent)', boxShadow: '0 0 30px #FE8E1160' }}
                />
              </span>
            </motion.h1>
          </div>

          {/* Description */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, delay: 0.8 }}
            className="max-w-3xl mx-auto space-y-4"
          >
            <p className="text-lg md:text-xl text-muted-foreground leading-relaxed font-medium"
               style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
              Real-time fleet visibility, exception monitoring, and{" "}
              <span className="text-foreground font-semibold px-2 py-1 rounded-md" style={{ background: 'linear-gradient(to right, #FE8E1133, #FE8E1118)' }}>
                proactive risk management
              </span>
            </p>
            <p className="text-base text-muted-foreground/80 leading-relaxed">
              Monitor your supply chain, track shipments, and get AI-powered insights across your entire logistics network.
            </p>
          </motion.div>
        </motion.div>

        {/* Buttons */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 1 }}
          className="flex flex-col sm:flex-row gap-6 justify-center items-center pt-4"
        >
          <motion.button
            whileHover={{
              scale: 1.05,
              boxShadow: "0 20px 40px rgba(0,0,0,0.3), 0 0 30px #FE8E1140",
              y: -2
            }}
            whileTap={{ scale: 0.98 }}
            onClick={onEnterFullscreen}
            className="group relative inline-flex items-center gap-3 px-8 py-4 text-white rounded-xl font-semibold text-lg shadow-xl transition-all duration-500 overflow-hidden"
            style={{ background: 'linear-gradient(to right, #FE8E11, #F4A854, #FE8E11e6)', border: '1px solid #FE8E1133' }}
          >
            <div className="absolute inset-0 bg-gradient-to-r from-white/20 via-white/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
            <motion.div
              className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent"
              initial={{ x: "-100%" }}
              whileHover={{ x: "100%" }}
              transition={{ duration: 0.8 }}
            />
            <Maximize className="relative z-10 w-5 h-5" />
            <span className="relative z-10 tracking-wide">Enter Fullscreen</span>
            <ArrowRight className="relative z-10 w-5 h-5 group-hover:translate-x-2 transition-transform duration-300" />
          </motion.button>

          <motion.button
            whileHover={{
              scale: 1.05,
              y: -2
            }}
            whileTap={{ scale: 0.98 }}
            onClick={onSkip}
            className="group relative inline-flex items-center gap-3 px-8 py-4 border-2 border-border/40 rounded-xl font-semibold text-lg hover:border-primary/40 transition-all duration-500 backdrop-blur-xl bg-background/60 hover:bg-background/90 shadow-lg overflow-hidden"
          >
            <div className="absolute inset-0 bg-gradient-to-r from-primary/5 via-transparent to-primary/5 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
            <span className="relative z-10 tracking-wide">Continue Without</span>
            <ArrowRight className="relative z-10 w-5 h-5 group-hover:translate-x-2 transition-transform duration-300" />
          </motion.button>
        </motion.div>
      </div>
    </DotGlobeHero>
  );
}

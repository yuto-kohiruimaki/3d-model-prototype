"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

export default function SunPage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loading, setLoading] = useState(true);

  // Refs for animation state to avoid re-renders
  const handStateRef = useRef({
    detected: false,
    x: 0,
    y: 0,
    pinch: 0, // 0 (closed) to 1 (open)
    velocityX: 0,
    velocityY: 0,
    prevIndexX: 0,
    prevIndexY: 0,
  });

  useEffect(() => {
    if (!containerRef.current || !videoRef.current) return;

    // --- Three.js Setup ---
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000); // Pure black for space

    const camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / window.innerHeight,
      0.1,
      1000
    );
    camera.position.z = 2.5;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    containerRef.current.appendChild(renderer.domElement);

    // --- Sun Particles Setup ---
    const particlesGeometry = new THREE.BufferGeometry();
    const particlesCount = 20000; // More particles for the sun

    const posArray = new Float32Array(particlesCount * 3);
    const colorArray = new Float32Array(particlesCount * 3);
    
    const originalPositions = new Float32Array(particlesCount * 3);
    const randoms = new Float32Array(particlesCount);

    // Sun colors
    const coreColor = new THREE.Color(0xffdd00); // Yellow core
    const surfaceColor = new THREE.Color(0xff4400); // Orange/Red surface
    const flareColor = new THREE.Color(0xff0000); // Red flares

    for (let i = 0; i < particlesCount; i++) {
      const r = 0.7 + (Math.random() - 0.5) * 0.05;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);

      const x = r * Math.sin(phi) * Math.cos(theta);
      const y = r * Math.sin(phi) * Math.sin(theta);
      const z = r * Math.cos(phi);

      posArray[i * 3] = x;
      posArray[i * 3 + 1] = y;
      posArray[i * 3 + 2] = z;
      
      originalPositions[i * 3] = x;
      originalPositions[i * 3 + 1] = y;
      originalPositions[i * 3 + 2] = z;
      
      randoms[i] = Math.random();

      // Color gradient based on radius (core vs surface)
      // More random mixing for turbulent look
      const mixRatio = Math.random();
      let particleColor;
      if (mixRatio < 0.6) {
          particleColor = coreColor.clone().lerp(surfaceColor, Math.random());
      } else {
          particleColor = surfaceColor.clone().lerp(flareColor, Math.random());
      }

      colorArray[i * 3] = particleColor.r;
      colorArray[i * 3 + 1] = particleColor.g;
      colorArray[i * 3 + 2] = particleColor.b;
    }

    particlesGeometry.setAttribute("position", new THREE.BufferAttribute(posArray, 3));
    particlesGeometry.setAttribute("color", new THREE.BufferAttribute(colorArray, 3));

    // Additive blending for glowing effect
    const material = new THREE.PointsMaterial({
      size: 0.012, // Slightly larger particles for glow
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const particlesMesh = new THREE.Points(particlesGeometry, material);
    scene.add(particlesMesh);

    // Sun Glow (Corona)
    const glowGeometry = new THREE.SphereGeometry(0.65, 32, 32);
    const glowMaterial = new THREE.MeshBasicMaterial({
      color: 0xffaa00,
      transparent: true,
      opacity: 0.15,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
    });
    const glowMesh = new THREE.Mesh(glowGeometry, glowMaterial);
    scene.add(glowMesh);
    
    // Outer Flare Glow
    const flareGeometry = new THREE.SphereGeometry(0.8, 32, 32);
    const flareMaterial = new THREE.MeshBasicMaterial({
      color: 0xff2200,
      transparent: true,
      opacity: 0.05,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
    });
    const flareMesh = new THREE.Mesh(flareGeometry, flareMaterial);
    scene.add(flareMesh);

    // --- MediaPipe Setup (Dynamic Import) ---
    let hands: any = null;

    const setupMediaPipe = async () => {
      try {
        const mpHands = await import("@mediapipe/hands");
        const HandsClass = mpHands.Hands || (mpHands as any).default?.Hands;

        if (!HandsClass) {
            console.error("Failed to load Hands class");
            return;
        }

        hands = new HandsClass({
          locateFile: (file: string) => {
            return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
          },
        });

        hands.setOptions({
          maxNumHands: 1,
          modelComplexity: 1,
          minDetectionConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });

        hands.onResults((results: any) => {
          if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
            setLoading(false);
            const landmarks = results.multiHandLandmarks[0];
            
            // Get thumb and index finger tip positions
            const thumbTip = landmarks[4];
            const indexTip = landmarks[8];
            
            // Calculate midpoint between thumb and index for slide detection
            const currentIndexX = (thumbTip.x + indexTip.x) / 2;
            const currentIndexY = (thumbTip.y + indexTip.y) / 2;
            
            // Calculate velocity (change in position)
            const velocityX = currentIndexX - handStateRef.current.prevIndexX;
            const velocityY = currentIndexY - handStateRef.current.prevIndexY;
            
            // Calculate center of palm
            const wrist = landmarks[0];
            const middleFingerBase = landmarks[9];
            const centerX = (wrist.x + middleFingerBase.x) / 2;
            const centerY = (wrist.y + middleFingerBase.y) / 2;

            // Calculate "openness" or "pinch"
            const distance = Math.sqrt(
              Math.pow(thumbTip.x - indexTip.x, 2) + 
              Math.pow(thumbTip.y - indexTip.y, 2)
            );
            
            // Normalize distance
            let pinch = Math.min(Math.max((distance - 0.02) / 0.4, 0), 1);

            // Check if middle/ring/pinky fingers are curled
            const middleTip = landmarks[12];
            const distWristToMiddleTip = Math.sqrt(
                Math.pow(wrist.x - middleTip.x, 2) + Math.pow(wrist.y - middleTip.y, 2)
            );
            const distWristToMiddleBase = Math.sqrt(
                Math.pow(wrist.x - middleFingerBase.x, 2) + Math.pow(wrist.y - middleFingerBase.y, 2)
            );
            const isMiddleFingerExtended = distWristToMiddleTip > distWristToMiddleBase * 1.4;

            const ringTip = landmarks[16];
            const pinkyTip = landmarks[20];
            const ringBase = landmarks[13];
            const pinkyBase = landmarks[17];
            
            const isRingExtended = Math.sqrt(Math.pow(wrist.x - ringTip.x, 2) + Math.pow(wrist.y - ringTip.y, 2)) > 
                                   Math.sqrt(Math.pow(wrist.x - ringBase.x, 2) + Math.pow(wrist.y - ringBase.y, 2)) * 1.4;
                                   
            const isPinkyExtended = Math.sqrt(Math.pow(wrist.x - pinkyTip.x, 2) + Math.pow(wrist.y - pinkyTip.y, 2)) > 
                                    Math.sqrt(Math.pow(wrist.x - pinkyBase.x, 2) + Math.pow(wrist.y - pinkyBase.y, 2)) * 1.4;

            if (isMiddleFingerExtended || isRingExtended || isPinkyExtended) {
                pinch = 0;
            }

            handStateRef.current = {
              detected: true,
              x: (centerX - 0.5) * 2,
              y: -(centerY - 0.5) * 2,
              pinch: pinch,
              velocityX: velocityX,
              velocityY: velocityY,
              prevIndexX: currentIndexX,
              prevIndexY: currentIndexY,
            };
          } else {
            handStateRef.current.detected = false;
          }
        });
      } catch (e) {
        console.error("Error loading MediaPipe:", e);
      }
    };

    setupMediaPipe();

    // --- Camera Setup ---
    const startCamera = async () => {
      if (!videoRef.current) return;
      
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: 640,
            height: 480,
            facingMode: "user"
          }
        });
        
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        
        const processVideo = async () => {
          if (!videoRef.current) return;
          if (videoRef.current.readyState === 4) {
            await hands.send({ image: videoRef.current });
          }
          requestAnimationFrame(processVideo);
        };
        processVideo();
      } catch (err) {
        console.error("Error accessing camera:", err);
        setLoading(false);
      }
    };

    startCamera();

    // --- Animation Loop ---
    let animationFrameId: number;
    const currentRotation = { x: 0, y: 0 };
    let currentScale = 1; // Base scale
    let targetScale = 1; // Target scale from pinch

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      const time = Date.now() * 0.001;
      const state = handStateRef.current;

      // Target values based on hand state
      let targetRotationX = 0.0001;
      let targetRotationY = 0.0005;

      if (state.detected) {
        // Finger slide controls rotation
        targetRotationY = state.velocityX * 3.0;
        targetRotationX = -state.velocityY * 3.0;
        
        // Pinch controls scale (expansion)
        // Map pinch 0-1 to scale 1.0-2.5 (or whatever max size desired)
        // Use square function for non-linear control
        const pinchStrength = Math.pow(state.pinch, 2);
        targetScale = 1 + pinchStrength * 1.5; 
      }
      // If not detected, targetScale persists (logic from planet page)

      // Smooth interpolation
      currentRotation.x += (targetRotationX - currentRotation.x) * 0.3;
      currentRotation.y += (targetRotationY - currentRotation.y) * 0.3;
      currentRotation.x *= 0.99;
      currentRotation.y *= 0.99;
      
      currentScale += (targetScale - currentScale) * 0.1;

      // Apply rotation
      particlesMesh.rotation.y += currentRotation.y;
      particlesMesh.rotation.x += currentRotation.x;
      
      // Apply scale to the entire mesh
      particlesMesh.scale.setScalar(currentScale);
      glowMesh.scale.setScalar(currentScale);
      flareMesh.scale.setScalar(currentScale);

      // Update particles for solar flare/turbulence effect
      const positions = particlesGeometry.attributes.position.array as Float32Array;
      
      for(let i = 0; i < particlesCount; i++) {
        const i3 = i * 3;
        const random = randoms[i];
        
        // Solar turbulence
        // Fast, fiery vibration
        const turbulence = Math.sin(time * 10 + random * 100) * 0.005; 
        
        // Slow, large flares (prominences)
        // Only affect some particles to create "tongues" of fire
        let flare = 0;
        if (random > 0.8) { // 20% of particles are active flares
             const flareSpeed = time * 2 + random * 10;
             // Flares rise and fall
             flare = Math.max(0, Math.sin(flareSpeed)) * 0.05 * (1 + (currentScale - 1)); 
        }

        const offset = turbulence + flare;
        
        // Apply position relative to original (scaled by mesh scale, but offset is local)
        // We modify the geometry itself for the flares
        positions[i3] = originalPositions[i3] * (1 + offset);
        positions[i3 + 1] = originalPositions[i3 + 1] * (1 + offset);
        positions[i3 + 2] = originalPositions[i3 + 2] * (1 + offset);
      }
      
      particlesGeometry.attributes.position.needsUpdate = true;

      renderer.render(scene, camera);
    };

    animate();

    const handleResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };

    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      cancelAnimationFrame(animationFrameId);
      if (containerRef.current && renderer.domElement) {
        containerRef.current.removeChild(renderer.domElement);
      }
      particlesGeometry.dispose();
      material.dispose();
      glowGeometry.dispose();
      glowMaterial.dispose();
      flareGeometry.dispose();
      flareMaterial.dispose();
      renderer.dispose();
      hands.close();
      
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  return (
    <div className="relative w-full h-screen overflow-hidden bg-black">
      <div ref={containerRef} className="absolute inset-0 z-10" />
      
      <video 
        ref={videoRef} 
        className="absolute top-0 left-0 w-32 h-24 object-cover opacity-50 z-20 pointer-events-none"
        style={{ transform: "scaleX(-1)" }}
        playsInline
      />
      
      {loading && (
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-white z-30 font-mono">
          Igniting Sun...
        </div>
      )}
      
      <div className="absolute bottom-8 left-8 text-white/50 z-30 font-mono text-sm pointer-events-none">
        <p>Interactive Solar System: Sun</p>
        <p>• Slide finger to spin</p>
        <p>• Pinch (Thumb+Index) to expand</p>
        <p>• Keep other fingers curled</p>
      </div>
    </div>
  );
}

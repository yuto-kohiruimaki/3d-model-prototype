"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

export default function PlanetPage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loading, setLoading] = useState(true);

  // Refs for animation state to avoid re-renders
  const handStateRef = useRef({
    detected: false,
    x: 0,
    y: 0,
    pinch: 0, // 0 (closed) to 1 (open)
    velocityX: 0, // Slide velocity in X direction
    velocityY: 0, // Slide velocity in Y direction
    prevIndexX: 0, // Previous frame index finger X position
    prevIndexY: 0, // Previous frame index finger Y position
  });

  useEffect(() => {
    if (!containerRef.current || !videoRef.current) return;

    // --- Three.js Setup ---
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050510);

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

    // --- Particles Setup ---
    const particlesGeometry = new THREE.BufferGeometry();
    const particlesCount = 12000;

    const posArray = new Float32Array(particlesCount * 3);
    const colorArray = new Float32Array(particlesCount * 3);
    
    const originalPositions = new Float32Array(particlesCount * 3);
    const randoms = new Float32Array(particlesCount);

    const baseColor = new THREE.Color(0x00aaff);
    const secondaryColor = new THREE.Color(0x4444ff);
    const activeColor = new THREE.Color(0xff0066); // Color when unstable

    for (let i = 0; i < particlesCount; i++) {
      const r = 0.7 + (Math.random() - 0.5) * 0.035; // Reduced to 70% size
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

      const mixedColor = baseColor.clone().lerp(secondaryColor, Math.random());
      colorArray[i * 3] = mixedColor.r;
      colorArray[i * 3 + 1] = mixedColor.g;
      colorArray[i * 3 + 2] = mixedColor.b;
    }

    particlesGeometry.setAttribute("position", new THREE.BufferAttribute(posArray, 3));
    particlesGeometry.setAttribute("color", new THREE.BufferAttribute(colorArray, 3));

    const material = new THREE.PointsMaterial({
      size: 0.008,
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const particlesMesh = new THREE.Points(particlesGeometry, material);
    scene.add(particlesMesh);

    const glowGeometry = new THREE.SphereGeometry(0.665, 32, 32); // Reduced to 70%
    const glowMaterial = new THREE.MeshBasicMaterial({
      color: 0x0044aa,
      transparent: true,
      opacity: 0.1,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
    });
    const glowMesh = new THREE.Mesh(glowGeometry, glowMaterial);
    scene.add(glowMesh);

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
            // This ensures that opening/closing the fingers (pinching) doesn't cause unwanted sliding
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
            
            // Normalize distance (approximate range 0.02 to 0.4 for better control)
            let pinch = Math.min(Math.max((distance - 0.02) / 0.4, 0), 1);

            // Check if middle finger is curled (closed) to avoid false positives when pointing
            // Compare distance of middle finger tip to wrist vs middle finger base to wrist
            const middleTip = landmarks[12];
            const distWristToMiddleTip = Math.sqrt(
                Math.pow(wrist.x - middleTip.x, 2) + Math.pow(wrist.y - middleTip.y, 2)
            );
            const distWristToMiddleBase = Math.sqrt(
                Math.pow(wrist.x - middleFingerBase.x, 2) + Math.pow(wrist.y - middleFingerBase.y, 2)
            );

            // If tip is closer to wrist than base (or very close to base), it's curled
            // Adjust threshold as needed. 
            // A simple check: if middle finger is extended, distTip > distBase * 1.5 usually.
            // If curled, distTip is roughly equal or less than distBase * 1.2
            
            const isMiddleFingerExtended = distWristToMiddleTip > distWristToMiddleBase * 1.4;

            // If middle finger is extended (like in a pointing gesture or open hand), 
            // we might want to ignore pinch OR require all fingers to be open for a different gesture.
            // But user wants "Thumb and Index only". 
            // So if middle finger is extended, we assume it's NOT a precise pinch/expand control intended by "Thumb+Index".
            // However, "Open hand to destabilize" implies opening ALL fingers might be natural.
            // Let's stick to the user's request: "Thumb and Index only".
            // If the user wants to control with JUST thumb and index, they usually curl other fingers.
            // If they extend index (pointing), pinch is high. We want to ignore that.
            
            // Wait, if "Index up" means pointing, then Middle is curled.
            // If Middle is curled, and Index is up, and Thumb is... where?
            // If Thumb is close to Index base, distance is small -> Pinch is 0.
            // If Thumb is away (relaxed), distance is large -> Pinch is high -> Instability.
            
            // The issue: "Index up" (Pointing) makes distance(Thumb, Index) large if Thumb is relaxed.
            // We need to ensure Thumb is ALSO active/extended, or that we are specifically looking for a "Pinch" gesture.
            
            // Let's try checking if the Middle finger is CLOSED. 
            // If Middle is CLOSED, we allow the interaction (assuming user is isolating Thumb/Index).
            // BUT, "Pointing" also has Middle closed.
            
            // Alternative: Check if Thumb is extended?
            // Or check the angle?
            
            // Let's try a different approach:
            // Only activate if the Middle, Ring, and Pinky are CURLED (closed).
            // This enforces a specific "Gun" or "Pinch" style hand shape where only Thumb and Index are moving.
            
            const ringTip = landmarks[16];
            const pinkyTip = landmarks[20];
            const ringBase = landmarks[13];
            const pinkyBase = landmarks[17];
            
            const isRingExtended = Math.sqrt(Math.pow(wrist.x - ringTip.x, 2) + Math.pow(wrist.y - ringTip.y, 2)) > 
                                   Math.sqrt(Math.pow(wrist.x - ringBase.x, 2) + Math.pow(wrist.y - ringBase.y, 2)) * 1.4;
                                   
            const isPinkyExtended = Math.sqrt(Math.pow(wrist.x - pinkyTip.x, 2) + Math.pow(wrist.y - pinkyTip.y, 2)) > 
                                    Math.sqrt(Math.pow(wrist.x - pinkyBase.x, 2) + Math.pow(wrist.y - pinkyBase.y, 2)) * 1.4;

            // If Middle, Ring, OR Pinky are extended, ignore the pinch (force stable).
            // This means user must curl these 3 fingers to control the planet.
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

    // --- Camera Setup (Custom implementation to avoid import issues) ---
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
        
        // Start processing loop
        const processVideo = async () => {
          if (!videoRef.current) return;
          
          if (videoRef.current.readyState === 4) { // HAVE_ENOUGH_DATA
            await hands.send({ image: videoRef.current });
          }
          
          requestAnimationFrame(processVideo);
        };
        
        processVideo();
      } catch (err) {
        console.error("Error accessing camera:", err);
        setLoading(false); // Hide loading even if failed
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
      let targetRotationX = 0.0001; // Default gentle rotation
      let targetRotationY = 0.0005;

      if (state.detected) {
        // Finger slide controls rotation (amplify the velocity for visible effect)
        targetRotationY = state.velocityX * 3.0; // Horizontal slide = Y rotation
        targetRotationX = -state.velocityY * 3.0; // Vertical slide = X rotation (inverted)
        
        // Open hand (high pinch value) = Expand planet
        // Use square function for non-linear control (finer control at low values)
        // Only update when hand is detected to persist the state
        const pinchStrength = Math.pow(state.pinch, 2);
        targetScale = 1 + pinchStrength * 1.5; 
      }
      // If hand is not detected, targetScale keeps its last value

      // Smooth interpolation with decay for rotation (momentum effect)
      currentRotation.x += (targetRotationX - currentRotation.x) * 0.3;
      currentRotation.y += (targetRotationY - currentRotation.y) * 0.3;
      
      // Apply decay to rotation for natural slow-down
      currentRotation.x *= 0.99;
      currentRotation.y *= 0.99;
      
      // Smooth interpolation for scale
      currentScale += (targetScale - currentScale) * 0.1;

      // Apply rotation
      particlesMesh.rotation.y += currentRotation.y;
      particlesMesh.rotation.x += currentRotation.x;
      
      // Apply scale to the entire mesh
      particlesMesh.scale.setScalar(currentScale);
      glowMesh.scale.setScalar(currentScale);

      // Update particles (just simple wave/vibration, no explosion)
      const positions = particlesGeometry.attributes.position.array as Float32Array;
      
      for(let i = 0; i < particlesCount; i++) {
        const i3 = i * 3;
        const random = randoms[i];
        
        // Base instability (always present)
        const baseVibration = Math.sin(time * 4 + random * 100) * 0.015; 
        const baseWave = Math.cos(time * 1 + random * 20) * 0.02;
        
        const offset = baseVibration + baseWave;
        
        // Apply position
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
      renderer.dispose();
      hands.close();
      
      // Stop camera stream
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  return (
    <div className="relative w-full h-screen overflow-hidden bg-black">
      <div ref={containerRef} className="absolute inset-0 z-10" />
      
      {/* Hidden video element for MediaPipe */}
      <video 
        ref={videoRef} 
        className="absolute top-0 left-0 w-32 h-24 object-cover opacity-50 z-20 pointer-events-none"
        style={{ transform: "scaleX(-1)" }} // Mirror for natural feel
        playsInline
      />
      
      {loading && (
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-white z-30 font-mono">
          Initializing Camera & AI...
        </div>
      )}
      
      <div className="absolute bottom-8 left-8 text-white/50 z-30 font-mono text-sm pointer-events-none">
        <p>Interactive Particle Planet</p>
        <p>• Slide finger to spin</p>
        <p>• Open hand to destabilize</p>
        <p>• Close hand to stabilize</p>
      </div>
    </div>
  );
}

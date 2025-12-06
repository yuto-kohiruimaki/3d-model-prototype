"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

export default function EarthPage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loading, setLoading] = useState(true);

  // Refs for animation state
  const handStateRef = useRef({
    detected: false,
    x: 0,
    y: 0,
    pinch: 0,
    velocityX: 0,
    velocityY: 0,
    prevIndexX: 0,
    prevIndexY: 0,
  });

  useEffect(() => {
    if (!containerRef.current || !videoRef.current) return;

    // --- Three.js Setup ---
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);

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

    // --- Earth Setup ---
    const earthGroup = new THREE.Group();
    scene.add(earthGroup);

    const textureLoader = new THREE.TextureLoader();

    // Earth Sphere
    const earthGeometry = new THREE.SphereGeometry(0.7, 64, 64);
    const earthMaterial = new THREE.MeshPhongMaterial({
      color: 0xffffff,
      specular: 0x333333,
      shininess: 5,
      map: textureLoader.load('https://raw.githubusercontent.com/mrdoob/three.js/master/examples/textures/planets/earth_atmos_2048.jpg'),
      specularMap: textureLoader.load('https://raw.githubusercontent.com/mrdoob/three.js/master/examples/textures/planets/earth_specular_2048.jpg'),
      normalMap: textureLoader.load('https://raw.githubusercontent.com/mrdoob/three.js/master/examples/textures/planets/earth_normal_2048.jpg'),
    });
    const earthMesh = new THREE.Mesh(earthGeometry, earthMaterial);
    earthGroup.add(earthMesh);

    // Clouds
    const cloudGeometry = new THREE.SphereGeometry(0.71, 64, 64);
    const cloudMaterial = new THREE.MeshPhongMaterial({
      map: textureLoader.load('https://raw.githubusercontent.com/mrdoob/three.js/master/examples/textures/planets/earth_clouds_1024.png'),
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const cloudMesh = new THREE.Mesh(cloudGeometry, cloudMaterial);
    earthGroup.add(cloudMesh);

    // Atmosphere Glow
    const glowGeometry = new THREE.SphereGeometry(0.73, 64, 64);
    const glowMaterial = new THREE.MeshBasicMaterial({
      color: 0x00aaff,
      transparent: true,
      opacity: 0.15,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
    });
    const glowMesh = new THREE.Mesh(glowGeometry, glowMaterial);
    earthGroup.add(glowMesh);

    // Lighting
    const ambientLight = new THREE.AmbientLight(0x333333);
    scene.add(ambientLight);

    const sunLight = new THREE.DirectionalLight(0xffffff, 1.5);
    sunLight.position.set(5, 3, 5);
    scene.add(sunLight);

    // --- MediaPipe Setup ---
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
            
            const thumbTip = landmarks[4];
            const indexTip = landmarks[8];
            
            const currentIndexX = (thumbTip.x + indexTip.x) / 2;
            const currentIndexY = (thumbTip.y + indexTip.y) / 2;
            
            const velocityX = currentIndexX - handStateRef.current.prevIndexX;
            const velocityY = currentIndexY - handStateRef.current.prevIndexY;
            
            const wrist = landmarks[0];
            const middleFingerBase = landmarks[9];
            const centerX = (wrist.x + middleFingerBase.x) / 2;
            const centerY = (wrist.y + middleFingerBase.y) / 2;

            const distance = Math.sqrt(
              Math.pow(thumbTip.x - indexTip.x, 2) + 
              Math.pow(thumbTip.y - indexTip.y, 2)
            );
            
            let pinch = Math.min(Math.max((distance - 0.02) / 0.4, 0), 1);

            // Finger curl check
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
          video: { width: 640, height: 480, facingMode: "user" }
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
    let currentScale = 1;
    let targetScale = 1;

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      const state = handStateRef.current;

      let targetRotationX = 0.0001;
      let targetRotationY = 0.0005;

      if (state.detected) {
        targetRotationY = state.velocityX * 3.0;
        targetRotationX = -state.velocityY * 3.0;
        
        const pinchStrength = Math.pow(state.pinch, 2);
        targetScale = 1 + pinchStrength * 1.5; 
      }

      currentRotation.x += (targetRotationX - currentRotation.x) * 0.3;
      currentRotation.y += (targetRotationY - currentRotation.y) * 0.3;
      currentRotation.x *= 0.99;
      currentRotation.y *= 0.99;
      
      currentScale += (targetScale - currentScale) * 0.1;

      earthGroup.rotation.y += currentRotation.y;
      earthGroup.rotation.x += currentRotation.x;
      
      // Rotate clouds slightly faster
      cloudMesh.rotation.y += 0.0002;
      
      earthGroup.scale.setScalar(currentScale);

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
      earthGeometry.dispose();
      earthMaterial.dispose();
      cloudGeometry.dispose();
      cloudMaterial.dispose();
      glowGeometry.dispose();
      glowMaterial.dispose();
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
          Loading Earth Data...
        </div>
      )}
      <div className="absolute bottom-8 left-8 text-white/50 z-30 font-mono text-sm pointer-events-none">
        <p>Interactive Earth Model</p>
        <p>• Slide finger to spin</p>
        <p>• Pinch (Thumb+Index) to expand</p>
        <p>• Keep other fingers curled</p>
      </div>
    </div>
  );
}

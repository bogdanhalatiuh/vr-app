import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { GLView } from "expo-gl";
import { Renderer, TextureLoader } from "expo-three";
import { THREE } from "expo-three";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import HeadGestureDetector from "./HeadGestureDetector";

const panoramaTexture = require("../../assets/crowd_panorama.jpg");

const VR_RENDERING = {
  horizontalFieldOfView: 96,
  pitchLimit: 68,
  rollLimit: 18,
  interPupillaryDistance: 0.064,
};

export default function VRViewer({
  orientation,
  topic,
  topicIndex,
  totalTopics,
  phase,
  timerRunning,
  gestureHint,
  onTimerComplete,
  onAccept,
  onSkip,
}) {
  const { width, height } = useWindowDimensions();
  const eyeWidth = width / 2;

  const leftEye = useMemo(() => ({ width: eyeWidth, height }), [eyeWidth, height]);
  const rightEye = useMemo(() => ({ width: eyeWidth, height }), [eyeWidth, height]);

  return (
    <View style={styles.root}>
      <View style={styles.eye}>
        <PanoramaSphere
          orientation={orientation}
          viewport={leftEye}
          eye="left"
        />
      </View>

      <View style={styles.eye}>
        <PanoramaSphere
          orientation={orientation}
          viewport={rightEye}
          eye="right"
        />
      </View>

      <View style={styles.divider} />

      <HeadGestureDetector
        orientation={orientation}
        onAccept={onAccept}
        onSkip={onSkip}
        active={phase === "choosing"}
      />
    </View>
  );
}

function PanoramaSphere({ orientation, viewport, eye }) {
  const orientationRef = useRef(orientation);
  const viewportRef = useRef(viewport);
  const frameRef = useRef(null);

  useEffect(() => {
    orientationRef.current = orientation;
  }, [orientation]);

  useEffect(() => {
    viewportRef.current = viewport;
  }, [viewport]);

  useEffect(() => {
    return () => {
      if (frameRef.current) {
        cancelAnimationFrame(frameRef.current);
      }
    };
  }, []);

  const handleContextCreate = useCallback(
    async (gl) => {
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x000000);
      const initialFieldOfView = getVerticalFieldOfView(
        VR_RENDERING.horizontalFieldOfView,
        viewport.width / viewport.height
      );
      const camera = new THREE.PerspectiveCamera(
        initialFieldOfView,
        viewport.width / viewport.height,
        0.1,
        1100
      );
      camera.rotation.order = "YXZ";

      const renderer = new Renderer({
        gl,
        width: gl.drawingBufferWidth,
        height: gl.drawingBufferHeight,
      });
      renderer.setClearColor(0x000000);
      renderer.setSize(gl.drawingBufferWidth, gl.drawingBufferHeight);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.LinearToneMapping;
      renderer.toneMappingExposure = 1.0;

      const ambient = new THREE.AmbientLight(0xffffff, 1.1);
      scene.add(ambient);
      const panorama = await new Promise((resolve, reject) => {
        new TextureLoader().load(panoramaTexture, resolve, undefined, reject);
      });
      panorama.colorSpace = THREE.SRGBColorSpace;
      panorama.minFilter = THREE.LinearFilter;
      panorama.magFilter = THREE.LinearFilter;

      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(500, 64, 48),
        new THREE.MeshBasicMaterial({
          map: panorama,
          side: THREE.BackSide,
        })
      );
      scene.add(sphere);

      const stageRig = new THREE.Object3D();
      scene.add(stageRig);

      const headRig = new THREE.Object3D();
      stageRig.add(headRig);
      headRig.add(camera);
      const eyeOffset = eye === "left" ? -0.5 : 0.5;
      camera.position.set(
        eyeOffset * VR_RENDERING.interPupillaryDistance,
        0,
        0
      );

      const render = () => {
        const currentViewport = viewportRef.current;
        const currentOrientation = orientationRef.current;
        const yaw = currentOrientation.viewerYaw;
        const pitch = clamp(currentOrientation.viewerPitch, -VR_RENDERING.pitchLimit, VR_RENDERING.pitchLimit);
        const roll = clamp(currentOrientation.viewerRoll, -VR_RENDERING.rollLimit, VR_RENDERING.rollLimit);

        camera.aspect = currentViewport.width / currentViewport.height;
        camera.fov = getVerticalFieldOfView(
          VR_RENDERING.horizontalFieldOfView,
          camera.aspect
        );
        camera.updateProjectionMatrix();
        headRig.rotation.order = "YXZ";
        headRig.rotation.y = THREE.MathUtils.degToRad(yaw);
        headRig.rotation.x = THREE.MathUtils.degToRad(-pitch);
        headRig.rotation.z = THREE.MathUtils.degToRad(roll);

        renderer.clear();
        renderer.render(scene, camera);

        gl.endFrameEXP();
        frameRef.current = requestAnimationFrame(render);
      };

      render();
    },
    [viewport.height, viewport.width]
  );

  return <GLView style={styles.panorama} onContextCreate={handleContextCreate} />;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function getVerticalFieldOfView(horizontalFieldOfView, aspect) {
  const safeAspect = Math.max(aspect, 0.01);
  const horizontalRadians = THREE.MathUtils.degToRad(horizontalFieldOfView);
  const verticalRadians =
    2 * Math.atan(Math.tan(horizontalRadians / 2) / safeAspect);
  return THREE.MathUtils.radToDeg(verticalRadians);
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: "row",
    backgroundColor: "#000",
  },
  eye: {
    flex: 1,
    overflow: "hidden",
  },
  panorama: StyleSheet.absoluteFillObject,
  divider: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: "50%",
    width: 2,
    backgroundColor: "rgba(255,255,255,0.06)",
  },
});

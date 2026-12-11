const stage = document.querySelector("#stage-art");
const still = document.querySelector("#avatar-still");
const caption = document.querySelector("#stage-caption");
const buttons = document.querySelectorAll("[data-action]");
const gyroToggle = document.querySelector("#gyro-toggle");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const touchOnly = matchMedia("(hover: none)");
const touchInput = matchMedia("(any-pointer: coarse)");

// Safari can ignore the viewport zoom limits. Keep single-finger scrolling available.
for (const type of ["gesturestart", "gesturechange"]) {
  document.addEventListener(type, (event) => {
    if (touchInput.matches) event.preventDefault();
  }, { passive: false });
}
document.addEventListener("touchmove", (event) => {
  if (event.touches.length > 1 && event.cancelable) event.preventDefault();
}, { passive: false });

function screenTilt(beta, gamma, angle) {
  const radians = Math.PI / 180;
  const pitch = beta * radians;
  const roll = gamma * radians;
  const rotation = angle * radians;

  // Project gravity onto the current screen axes so tilt also works in landscape.
  const x = -Math.cos(pitch) * Math.sin(roll);
  const y = Math.sin(pitch);
  const z = Math.cos(pitch) * Math.cos(roll);
  const right = x * Math.cos(rotation) + y * Math.sin(rotation);
  const up = y * Math.cos(rotation) - x * Math.sin(rotation);

  return {
    yaw: -Math.atan2(right, Math.hypot(up, z)) / radians,
    pitch: Math.atan2(up, z) / radians,
  };
}

function gazeFromTilt(delta, [min, max]) {
  const magnitude = Math.min(1, Math.max(0, (Math.abs(delta) - 1) / 24));
  return magnitude * (delta < 0 ? min : max);
}

function showAvatar(pack) {
  still.src = pack.layers.flat;
  still.hidden = false;

  if (!window.BotAvatar) {
    caption.textContent = "静态头像";
    return;
  }

  window.BotAvatar.define("husky", pack);

  const avatar = document.createElement("bot-avatar");
  avatar.className = "avatar-model";
  avatar.setAttribute("rig", "husky");
  avatar.setAttribute("track", "page");
  avatar.setAttribute("idle", "0 0");
  avatar.setAttribute("aria-hidden", "true");

  const orientation = window.DeviceOrientationEvent;
  const sensorAvailable = window.isSecureContext && Boolean(orientation);
  let gyroState = "off";
  let gyroMessage = "";
  let sensorTimer;
  let neutral;
  let tiltGaze = [0, 0];
  let touchPointer = null;

  function canUseGyro() {
    return sensorAvailable && touchInput.matches && !reduceMotion.matches;
  }

  function updateControls() {
    gyroToggle.hidden = !canUseGyro();
    gyroToggle.disabled = gyroState === "requesting" || gyroState === "waiting";
    gyroToggle.setAttribute("aria-pressed", String(gyroState === "on"));

    if (reduceMotion.matches) {
      caption.textContent = "已减少动态效果";
    } else if (gyroMessage) {
      caption.textContent = gyroMessage;
    } else if (gyroState === "on") {
      caption.textContent = "倾斜手机，看看它的反应";
    } else if (touchOnly.matches) {
      caption.textContent = canUseGyro() ? "拖动头像，或开启陀螺仪" : "拖动头像，看看它的反应";
    } else {
      caption.textContent = "移动光标，看看它的反应";
    }
  }

  function stopGyro(message = "") {
    window.removeEventListener("deviceorientation", followTilt);
    clearTimeout(sensorTimer);
    neutral = undefined;
    gyroState = "off";
    gyroMessage = message;
    avatar.setAttribute("track", "page");
    avatar.rest();
    updateControls();
  }

  function followTilt({ beta, gamma }) {
    if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return;

    const angle = ((screen.orientation?.angle ?? window.orientation ?? 0) + 360) % 360;
    const tilt = screenTilt(beta, gamma, angle);
    if (neutral?.angle !== angle) neutral = { ...tilt, angle };

    if (gyroState === "waiting") {
      clearTimeout(sensorTimer);
      gyroState = "on";
      gyroMessage = "";
      avatar.setAttribute("track", "hover");
      updateControls();
    }

    const pitch = ((tilt.pitch - neutral.pitch + 540) % 360) - 180;
    tiltGaze = [
      gazeFromTilt(tilt.yaw - neutral.yaw, avatar.config.gazeYaw),
      gazeFromTilt(pitch, avatar.config.gazePitch),
    ];
    if (touchPointer === null) avatar.setGaze(...tiltGaze);
  }

  gyroToggle.addEventListener("click", async () => {
    if (gyroState === "on") {
      stopGyro();
      return;
    }

    gyroState = "requesting";
    gyroMessage = "";
    updateControls();

    try {
      if (typeof orientation.requestPermission === "function") {
        const permission = await orientation.requestPermission();
        if (permission !== "granted") {
          stopGyro("陀螺仪权限未开启，可以拖动头像");
          return;
        }
      }
    } catch {
      stopGyro("无法访问陀螺仪，可以拖动头像");
      return;
    }

    if (!canUseGyro()) {
      stopGyro();
      return;
    }

    gyroState = "waiting";
    gyroMessage = "正在读取陀螺仪…";
    updateControls();
    window.addEventListener("deviceorientation", followTilt);
    sensorTimer = setTimeout(() => stopGyro("未收到陀螺仪数据，可以拖动头像"), 3000);
  });

  avatar.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch" && event.isPrimary) touchPointer = event.pointerId;
  });
  for (const type of ["pointerup", "pointercancel"]) {
    window.addEventListener(type, (event) => {
      if (event.pointerId !== touchPointer) return;
      touchPointer = null;
      // Restore the last tilt after the renderer processes the touch pointer leaving.
      requestAnimationFrame(() => {
        if (gyroState === "on" && touchPointer === null) avatar.setGaze(...tiltGaze);
      });
    });
  }

  function updateMotion() {
    if (reduceMotion.matches) {
      avatar.setAttribute("pose", "0 0");
    } else {
      avatar.removeAttribute("pose");
    }

    if (!avatar.hasAttribute("data-ready")) return;

    for (const button of buttons) {
      button.disabled = reduceMotion.matches && button.dataset.action !== "blink";
    }

    if (!canUseGyro() && gyroState !== "off" && gyroState !== "requesting") {
      stopGyro();
    } else {
      updateControls();
    }
  }

  avatar.addEventListener("load", () => {
    fallbackObserver.disconnect();
    avatar.setAttribute("data-ready", "");
    still.hidden = true;
    avatar.setAttribute("aria-label", still.alt);
    avatar.setAttribute("role", "img");
    avatar.removeAttribute("aria-hidden");
    updateMotion();
    reduceMotion.addEventListener("change", updateMotion);
    touchOnly.addEventListener("change", updateMotion);
    touchInput.addEventListener("change", updateMotion);
  }, { once: true });

  // The renderer removes its canvas if it cannot draw the pack with WebGL.
  const fallbackObserver = new MutationObserver(() => {
    if (avatar.querySelector("canvas")) return;
    fallbackObserver.disconnect();
    caption.textContent = "静态头像";
  });
  fallbackObserver.observe(avatar, { childList: true });

  for (const button of buttons) {
    let currentPlay;
    button.addEventListener("click", async () => {
      const play = avatar.play(button.dataset.action);
      currentPlay = play;
      button.setAttribute("data-playing", "");
      await play;
      if (currentPlay === play) button.removeAttribute("data-playing");
    });
  }

  updateMotion();
  stage.append(avatar);
}

try {
  const packText = document.querySelector("#avatar-pack").textContent;
  const pack = JSON.parse(packText);
  const download = document.querySelector("a[download]");
  download.href = URL.createObjectURL(new Blob([packText], { type: "application/json" }));
  showAvatar(pack);
} catch (error) {
  caption.textContent = "头像加载失败";
  console.error(error);
}

const stage = document.querySelector("#stage-art");
const still = document.querySelector("#avatar-still");
const caption = document.querySelector("#stage-caption");
const buttons = document.querySelectorAll("[data-action]");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const touchOnly = matchMedia("(hover: none)");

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

    if (reduceMotion.matches) {
      caption.textContent = "已减少动态效果";
    } else {
      caption.textContent = touchOnly.matches ? "拖动头像，看看它的反应" : "移动光标，看看它的反应";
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

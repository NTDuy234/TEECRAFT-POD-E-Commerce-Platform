export function flyToCart(imgSrc: string, originEl?: HTMLElement | null) {
  if (typeof document === "undefined" || !imgSrc) return;
  const cartTarget = document.querySelector(".cart-icon") as HTMLElement | null;
  if (!cartTarget) return;

  const targetRect = cartTarget.getBoundingClientRect();
  const originRect = originEl?.getBoundingClientRect();
  const size = 76;

  // Clamp origin inside viewport so flight always starts visibly near the user's cursor/button
  const rawStartX = originRect
    ? originRect.left + originRect.width / 2 - size / 2
    : window.innerWidth / 2 - size / 2;
  const rawStartY = originRect
    ? Math.max(80, Math.min(window.innerHeight - 90, originRect.top + originRect.height / 2 - size / 2))
    : window.innerHeight / 2 - size / 2;

  const endX = targetRect.left + targetRect.width / 2 - size / 2;
  const endY = targetRect.top + targetRect.height / 2 - size / 2;

  const dx = endX - rawStartX;
  const dy = endY - rawStartY;
  // Arc lift upwards for a clear parabolic trajectory
  const arcLift = -Math.max(70, Math.abs(dy) * 0.18);

  const flyer = document.createElement("img");
  flyer.src = imgSrc;
  flyer.alt = "";
  flyer.style.cssText = [
    "position: fixed",
    `left: ${rawStartX}px`,
    `top: ${rawStartY}px`,
    `width: ${size}px`,
    `height: ${size}px`,
    "object-fit: cover",
    "border-radius: 50%",
    "border: 3px solid #ffffff",
    "box-shadow: 0 12px 28px rgba(0, 0, 0, 0.28), 0 0 0 2px #00b9bd",
    "z-index: 9999",
    "pointer-events: none",
  ].join(";");
  document.body.appendChild(flyer);

  const anim = flyer.animate(
    [
      { transform: "translate(0px, 0px) scale(1)", opacity: 1 },
      {
        transform: `translate(${dx * 0.25}px, ${dy * 0.18 + arcLift * 0.65}px) scale(0.95)`,
        opacity: 1,
        offset: 0.25,
      },
      {
        transform: `translate(${dx * 0.55}px, ${dy * 0.45 + arcLift}px) scale(0.82)`,
        opacity: 1,
        offset: 0.55,
      },
      {
        transform: `translate(${dx * 0.85}px, ${dy * 0.8 + arcLift * 0.3}px) scale(0.56)`,
        opacity: 0.95,
        offset: 0.85,
      },
      {
        transform: `translate(${dx}px, ${dy}px) scale(0.32)`,
        opacity: 0.4,
      },
    ],
    {
      duration: 1100,
      easing: "ease-in-out",
      fill: "forwards",
    },
  );

  const finish = () => {
    flyer.remove();
    cartTarget.classList.remove("tf-cart-pulse");
    void cartTarget.offsetWidth;
    cartTarget.classList.add("tf-cart-pulse");
  };

  if (anim && typeof anim.finished?.then === "function") {
    anim.finished.then(finish).catch(finish);
  } else {
    window.setTimeout(finish, 1100);
  }
}

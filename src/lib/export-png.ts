export async function downloadPng(element: HTMLElement, name: string) {
  const { toPng } = await import("html-to-image");
  const link = document.createElement("a");
  link.download = name + ".png";
  link.href = await toPng(element, {
    backgroundColor: getComputedStyle(document.body).backgroundColor,
    // The selection lives off screen. Reset positioning only in the cloned PNG.
    style: { position: "static", inset: "auto", padding: "22px", boxSizing: "border-box" },
    width: element.offsetWidth + 44,
    height: element.offsetHeight + 44,
    pixelRatio: Math.min(2, 16000 / (element.offsetHeight + 44)),
    filter: (node) => !(node instanceof HTMLElement && node.hasAttribute("data-no-export")),
  });
  link.click();
}

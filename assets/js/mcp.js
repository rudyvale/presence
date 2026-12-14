(() => {
  const widgets = document.querySelectorAll("[data-mcp-copy]");
  widgets.forEach((controls) => {
    const code = document.getElementById(controls.dataset.mcpCopy);
    const button = controls.querySelector("button");
    const status = controls.querySelector('[role="status"]');
    button.addEventListener("click", async () => {
      widgets.forEach((widget) => { widget.querySelector('[role="status"]').textContent = ""; });
      try {
        await navigator.clipboard.writeText(code.textContent.trim());
        status.textContent = "Copied.";
      } catch {
        const range = document.createRange();
        range.selectNodeContents(code);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        status.textContent = "Copy the selected text.";
      }
    });
    controls.hidden = false;
  });
})();

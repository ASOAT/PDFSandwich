// Capture the Electron compositor even if the isolated test window is hidden.
export async function captureWindow(app,page,path) {
  if (!process.env.PDFSANDWICH_TEST_HIDDEN) return page.screenshot({path});
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  });
  await app.evaluate(async ({BrowserWindow},file) => {
    const win=BrowserWindow.getAllWindows()[0];
    win.webContents.invalidate();
    const image=await win.capturePage(undefined,{stayHidden:true,stayAwake:true});
    if(image.isEmpty())throw new Error('Empty window capture');
    process.getBuiltinModule('node:fs').writeFileSync(file,image.toPNG());
  },path);
}

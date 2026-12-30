/**
 * Ends a test script: stops its own browser at once and exits with 1 when a test failed.
 * browser.close() lets Chrome close in its own time, which can take 20 seconds on Windows.
 */
const { execFileSync } = require('child_process');

module.exports = async (browser, failed) => {
  if (process.platform === 'win32') {
    const { processInfo } = await (await browser.newBrowserCDPSession()).send('SystemInfo.getProcessInfo');
    const gone = new Promise((resolve) => { browser.on('disconnected', resolve); });
    try { execFileSync('taskkill', ['/PID', String(processInfo.find((p) => p.type === 'browser').id), '/T', '/F'], { stdio: 'ignore' }); } catch { /* it had stopped */ }
    await Promise.race([gone, new Promise((resolve) => { setTimeout(resolve, 5000); })]);
  }
  await Promise.race([browser.close(), new Promise((resolve) => { setTimeout(resolve, 5000); })]);
  process.exit(failed ? 1 : 0);
};

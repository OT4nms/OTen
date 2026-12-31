import test from "node:test";
import assert from "node:assert/strict";
import {
  CANVA_FULL_SCOPES,
  appendBuiltWithOtenDescription,
  buildMissingPluginCard,
  detectPluginIntent,
  hasCanvaBrandTemplateScope,
  hasCanvaFolderReadScope,
  hasCanvaFolderWriteScope,
  hasRequiredCanvaWriteScopes,
  injectBuiltWithOtenReadme,
  isSafeGithubFilePath,
  isSecretFilePath,
  parseCanvaDesignTitle,
  parseCanvaFolderName,
  parseCanvaPresetFromMessage,
  parseGithubRepoNameFromMessage,
  resolveCanvaDesignType,
} from "../server/pluginActions.ts";

test("detectPluginIntent matches Canva, Gmail, Drive, GitHub, Spotify across EN/FR/AR/Darija", () => {
  const canvaDr = detectPluginIntent("9ad lia templant f Canva l instagram post");
  assert.ok(canvaDr);
  assert.equal(canvaDr.primary, "canva");
  assert.equal(canvaDr.wantsCreate, true);
  assert.equal(canvaDr.wantsTemplate, true);

  const canvaAr = detectPluginIntent("صمم ليا بوستر ف كانفا");
  assert.ok(canvaAr);
  assert.equal(canvaAr.primary, "canva");
  assert.equal(canvaAr.wantsCreate, true);

  const gmailDr = detectPluginIntent("sift email l test@example.com");
  assert.ok(gmailDr);
  assert.equal(gmailDr.primary, "gmail");
  assert.equal(gmailDr.wantsSend, true);

  const driveEn = detectPluginIntent("list my Google Drive files");
  assert.ok(driveEn);
  assert.equal(driveEn.primary, "drive");
  assert.equal(driveEn.wantsList, true);

  const ghPush = detectPluginIntent("push this project to GitHub");
  assert.ok(ghPush);
  assert.equal(ghPush.primary, "github");
  assert.equal(ghPush.wantsPush, true);

  const spotify = detectPluginIntent("show my Spotify recently played");
  assert.ok(spotify);
  assert.equal(spotify.primary, "spotify");

  // False positives should be ignored
  assert.equal(detectPluginIntent("my hard drive is full"), null);
  assert.equal(detectPluginIntent("what is Canva"), null);
  assert.equal(detectPluginIntent("hello how are you"), null);
});

test("Canva scopes & design presets resolve safely", () => {
  assert.equal(hasRequiredCanvaWriteScopes("design:meta:read"), false);
  assert.equal(hasRequiredCanvaWriteScopes(CANVA_FULL_SCOPES), true);
  assert.equal(hasCanvaBrandTemplateScope("design:meta:read"), false);
  assert.equal(hasCanvaBrandTemplateScope(CANVA_FULL_SCOPES), true);

  const pres = resolveCanvaDesignType("presentation");
  assert.deepEqual(pres.designType, { type: "preset", name: "presentation" });

  const ig = resolveCanvaDesignType("instagram_post");
  assert.deepEqual(ig.designType, { type: "custom", width: 1080, height: 1080 });

  const custom = resolveCanvaDesignType("custom", 1200, 628);
  assert.deepEqual(custom.designType, { type: "custom", width: 1200, height: 628 });

  assert.equal(parseCanvaPresetFromMessage("create a youtube thumbnail in canva"), "youtube_thumbnail");
  assert.equal(parseCanvaPresetFromMessage("9ad presentation f canva"), "presentation");
  assert.equal(parseCanvaDesignTitle('create a poster in canva titled "Summer Sale"'), "Summer Sale");
});

test("buildMissingPluginCard produces connect, reconnect, and unconfigured states", () => {
  const unconf = buildMissingPluginCard({ provider: "canva", configured: false, connected: false, isDarija: true });
  assert.equal(unconf.kind, "unconfigured");

  const connect = buildMissingPluginCard({
    provider: "canva",
    configured: true,
    connected: false,
    retryPrompt: "create poster in canva",
    isDarija: false,
  });
  assert.equal(connect.kind, "connect");
  assert.equal(connect.retry_prompt, "create poster in canva");

  const scopeUpgrade = buildMissingPluginCard({
    provider: "canva",
    configured: true,
    connected: true,
    missingScope: true,
    isDarija: true,
  });
  assert.equal(scopeUpgrade.kind, "reconnect");
  assert.equal(scopeUpgrade.missing_scope, true);
});

test("GitHub path sanitization blocks secrets and path traversal", () => {
  assert.equal(isSafeGithubFilePath("src/index.ts"), true);
  assert.equal(isSafeGithubFilePath("README.md"), true);
  assert.equal(isSafeGithubFilePath(".env"), false);
  assert.equal(isSafeGithubFilePath(".env.local"), false);
  assert.equal(isSafeGithubFilePath("firebase-applet-config.json"), false);
  assert.equal(isSafeGithubFilePath("../secret.txt"), false);
  assert.equal(isSafeGithubFilePath("certs/server.key"), false);
  assert.equal(isSecretFilePath("data/app.db"), true);
  assert.equal(parseGithubRepoNameFromMessage('push to repo "my-cool-app"'), "my-cool-app");
});

test("Canva folders scopes, intents, and name parsing", () => {
  assert.equal(hasCanvaFolderReadScope("design:meta:read"), false);
  assert.equal(hasCanvaFolderReadScope(CANVA_FULL_SCOPES), true);
  assert.equal(hasCanvaFolderWriteScope("design:content:write"), false);
  assert.equal(hasCanvaFolderWriteScope(CANVA_FULL_SCOPES), true);

  const fEn = detectPluginIntent('dir creat folder "Campaign 2026" f canva');
  assert.ok(fEn);
  assert.equal(fEn.primary, "canva");
  assert.equal(fEn.wantsFolder, true);
  assert.equal(fEn.wantsCreate, true);

  const fAr = detectPluginIntent("قاد ليا مجلد سميتو تصاميمي ف كانفا");
  assert.ok(fAr);
  assert.equal(fAr.primary, "canva");
  assert.equal(fAr.wantsFolder, true);
  assert.equal(fAr.wantsCreate, true);

  assert.equal(parseCanvaFolderName('create folder "Client Brand Kit" in canva'), "Client Brand Kit");
  assert.equal(parseCanvaFolderName("create folder named SummerAssets in canva"), "SummerAssets");
  assert.equal(parseCanvaFolderName("قاد ليا مجلد سميتو تصاميمي ف كانفا"), "تصاميمي");
});

test("GitHub publish intents and Built with OTen attribution", () => {
  const ghDr = detectPluginIntent("tnxro f github");
  assert.ok(ghDr);
  assert.equal(ghDr.primary, "github");
  assert.equal(ghDr.wantsPush, true);

  const ghAr = detectPluginIntent("انشر المشروع على جيت هاب");
  assert.ok(ghAr);
  assert.equal(ghAr.primary, "github");
  assert.equal(ghAr.wantsPush, true);

  const created = injectBuiltWithOtenReadme("", "My App", "Cool web app");
  assert.match(created, /^# My App/);
  assert.match(created, /Built%20with-OTen%20Studio/);
  assert.match(created, /Built with <strong>OTen Studio<\/strong>/);

  const injected = injectBuiltWithOtenReadme("# Existing\n\nHello world", "Existing");
  assert.match(injected, /^# Existing\n\n!\[Built with OTen\]/);
  assert.match(injected, /Hello world/);

  // Idempotent if badge already present
  const once = injectBuiltWithOtenReadme(injected, "Existing");
  assert.equal((once.match(/Built%20with-OTen%20Studio/g) || []).length, 1);

  assert.equal(appendBuiltWithOtenDescription(""), "Built with OTen Studio");
  assert.equal(appendBuiltWithOtenDescription("My App"), "My App — Built with OTen Studio");
  assert.equal(appendBuiltWithOtenDescription("Already Built with OTen"), "Already Built with OTen");
});


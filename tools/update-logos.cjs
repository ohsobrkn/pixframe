const {execFileSync} = require("node:child_process");
const {createInterface} = require("node:readline/promises");
const path = require("node:path");
const syncLogos = require("./sync-logos.cjs");

process.chdir(path.resolve(__dirname, ".."));
const git = (...args) => execFileSync("git", ["-c","core.quotepath=false",...args], {encoding:"utf8"}).trim();
async function main() {
  syncLogos();
  console.log("本地已更新，刷新 index.html 即可预览。");
  if (!require("node:fs").existsSync(".git")) return;
  const paths = ["assets/logos","assets/packed.js"];
  const changed = git("status","--short","--untracked-files=all","--",...paths);
  if (!changed) return console.log("没有待发布的标志变更。");
  console.log(changed);
  if (!git("branch","--list","main") || !git("branch","-r","--list","origin/main")) {
    return console.log("尚未配置 main 和 origin/main，本次只更新本地。");
  }
  if (git("branch","--show-current")!=="main" || git("rev-parse","HEAD")!==git("rev-parse","origin/main") ||
      git("diff","--cached","--name-only")) {
    throw Error("请先检查分支、待推送的提交或已暂存的文件。本次只更新本地。");
  }
  const prompt = createInterface({input:process.stdin,output:process.stdout});
  try {
    const answer=await prompt.question("将以上标志变更提交至 origin/main 并公开发布到 GitHub Pages？[y/N] ");
    if (answer.trim().toLowerCase()!=="y") return;
  } finally {
    prompt.close();
  }
  git("add","--",...paths);
  git("commit","-m","Update built-in logos","--only","--",...paths);
  git("push","origin","main");
  console.log("已推送。GitHub Actions 将更新网站和供下载的离线包。");
}
main().catch(error=>{
  console.error(error.code==="ENOENT" ? "未找到 Git，请安装 Git 后发布。" : error.message);
  process.exitCode=1;
});

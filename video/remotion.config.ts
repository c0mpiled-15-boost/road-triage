import { Config } from "@remotion/cli/config";

// 動画素材（mp4・wav）は TypeScript 以外のファイルを置かない検査の対象外である docs/ に置く
Config.setPublicDir("../docs/demo/video-assets");

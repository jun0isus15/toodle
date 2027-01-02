/** 한 서버가 주소를 보고 화면을 고른다. 로그인 잠금과 비밀 값을 함께 쓴다. */
import { manageRoutes } from '../manage/index.mjs';
import { postRoutes, serve } from './server.mjs';

const editor = serve(postRoutes); // writer.toodle.page
// admin.toodle.page. /edit 에서 같은 편집기가 열리므로 글 저장 길도 함께 연다.
const manage = serve({ ...postRoutes, ...manageRoutes }, '/manage');

export default {
  fetch: (request, env) => (new URL(request.url).hostname === 'admin.toodle.page' ? manage : editor).fetch(request, env),
};

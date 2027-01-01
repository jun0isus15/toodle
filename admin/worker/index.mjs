/** 한 서버가 주소를 보고 화면을 고른다. 로그인 잠금과 비밀 값을 함께 쓴다. */
import { manageRoutes } from '../manage/index.mjs';
import { postRoutes, serve } from './server.mjs';

const editor = serve(postRoutes); // writer.toodle.page
const manage = serve(manageRoutes, '/manage'); // admin.toodle.page

export default {
  fetch: (request, env) => (new URL(request.url).hostname === 'admin.toodle.page' ? manage : editor).fetch(request, env),
};

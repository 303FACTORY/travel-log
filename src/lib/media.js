// R2에 올린 파일 주소. 공개 화면은 /media/<key> (공개한 여행만), 관리자는 로그인한 상태로 /api/admin/media/<key>
export const mediaUrl=m=>m.r2_key?`/media/${m.r2_key}`:(m.url||null);
export const adminMediaUrl=m=>m.r2_key?`/api/admin/media/${m.r2_key}`:(m.url||null);

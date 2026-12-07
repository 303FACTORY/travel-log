// R2에 올린 파일은 /media/<key> 로 내려줌 (2단계 사진 업로드에서 사용)
export const mediaUrl=m=>m.r2_key?`/media/${m.r2_key}`:(m.url||null);

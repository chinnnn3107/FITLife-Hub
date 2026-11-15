'use strict';
const multer=require('multer');
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {fail}=require('../../shared/salesUtils');
const env=require('../../config/env');
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:3*1024*1024,files:1,fields:0}}).single('file');
const uploadDir=path.resolve(process.env.IMAGE_UPLOAD_DIR||path.join(__dirname,'../../../uploads'));
function receive(req,res,next) {
  upload(req,res,err=>{
    if(err) {try{fail(422,'VALIDATION_ERROR','Ảnh tối đa 3 MB, chỉ chọn một tệp.','Choose one image up to 3 MB.');}catch(e){return next(e);}}
    next();
  });
}
async function store(file) {
  if(env.isProd && !process.env.IMAGE_UPLOAD_DIR)fail(503,'SERVICE_UNAVAILABLE','Chưa cấu hình nơi lưu ảnh bền vững.','Configure a persistent IMAGE_UPLOAD_DIR or replace the image storage adapter.');
  if(!file)fail(422,'VALIDATION_ERROR','Hãy chọn ảnh.','Choose an image.');
  const b=file.buffer;
  const ext=b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'png':b[0]===255&&b[1]===216&&b[2]===255?'jpg':b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'?'webp':null;
  if(!ext)fail(422,'VALIDATION_ERROR','Chỉ hỗ trợ PNG, JPG hoặc WebP.','Only PNG, JPG and WebP images are supported.');
  await fs.mkdir(uploadDir,{recursive:true});
  const name=randomUUID()+'.'+ext;
  await fs.writeFile(path.join(uploadDir,name),b,{flag:'wx'});
  return {imageUrl:'/uploads/'+name,remove:()=>fs.unlink(path.join(uploadDir,name)).catch(()=>{})};
}
module.exports={receive,store,uploadDir};

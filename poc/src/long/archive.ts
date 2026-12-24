// PNG/JPEG 已压缩。按 ZIP STORE 写入，不重复压缩，也不同时解码多张图。
const table=Uint32Array.from({length:256},(_,i)=>{
  let n=i
  for(let k=0;k<8;k++) n=(n>>>1)^((n&1)?0xedb88320:0)
  return n
})
export async function archive(files:File[]){
  if(!files.length || files.length>65535) throw new Error('页数超出 ZIP 范围')
  const body:BlobPart[]=[],directory:BlobPart[]=[]
  let offset=0,size=0
  for(const file of files){
    const name=new TextEncoder().encode(file.name)
    if(offset+file.size+name.length+30>=0xffffffff) throw new Error('文件过大，请逐页保存')
    let crc=0xffffffff
    for(const b of new Uint8Array(await file.arrayBuffer())) crc=table[(crc^b)&255]^(crc>>>8)
    const local=new DataView(new ArrayBuffer(30))
    local.setUint32(0,0x04034b50,true)
    local.setUint16(4,20,true)
    local.setUint16(6,0x800,true)
    local.setUint16(12,33,true)
    local.setUint32(14,~crc,true)
    local.setUint32(18,file.size,true)
    local.setUint32(22,file.size,true)
    local.setUint16(26,name.length,true)
    const central=new DataView(new ArrayBuffer(46))
    central.setUint32(0,0x02014b50,true)
    central.setUint16(4,20,true)
    new Uint8Array(central.buffer,6,26).set(new Uint8Array(local.buffer,4))
    central.setUint32(42,offset,true)
    body.push(local.buffer,name,file)
    directory.push(central.buffer,name)
    offset+=30+name.length+file.size
    size+=46+name.length
  }
  if(offset+size+22>=0xffffffff) throw new Error('压缩包过大，请逐页保存')
  const end=new DataView(new ArrayBuffer(22))
  end.setUint32(0,0x06054b50,true)
  end.setUint16(8,files.length,true)
  end.setUint16(10,files.length,true)
  end.setUint32(12,size,true)
  end.setUint32(16,offset,true)
  return new File([...body,...directory,end.buffer],'recipe-pages.zip',{type:'application/zip'})
}

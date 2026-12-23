'use strict';

const receipts=(()=>{
  const format='no-parity-audit-receipt', version=1, algorithm='SHA-256';
  const maxReport=5*1024*1024, maxReceipt=4096;
  const subtle=window.crypto?.subtle;
  const available=typeof subtle?.digest==='function';
  const download=$('downloadReceipt'), note=$('receiptNote'), result=$('receiptResult');
  const reportFile=$('reportFile'), receiptFile=$('receiptFile');
  let latest, exportRun=0, checkRun=0;

  async function sha256(blob){
    const hash=await subtle.digest(algorithm,await blob.arrayBuffer());
    return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
  }

  function reset(){
    exportRun++;
    checkRun++;
    latest=null;
    download.disabled=true;
    reportFile.value=receiptFile.value='';
    reportFile.disabled=receiptFile.disabled=!available;
    result.textContent='';
    note.textContent=available?'Export JSON first to save a receipt for that download.'
      :'Web Crypto unavailable. JSON export still works. Try a current browser over HTTPS or on localhost for receipts.';
  }

  async function capture(blob){
    if(!available)return;
    const run=++exportRun;
    latest=null;
    download.disabled=true;
    if(blob.size>maxReport){
      note.textContent='Export exceeds the 5 MiB receipt limit.';
      return;
    }
    note.textContent='Hashing export…';
    try{
      const digest=await sha256(blob);
      if(run!==exportRun)return;
      latest={format,version,algorithm,digest,byteLength:blob.size};
      download.disabled=false;
      note.textContent='For the last JSON export ('+blob.size+' bytes). Exporting again replaces this receipt.';
    }catch{
      if(run===exportRun)note.textContent='Could not hash this export. JSON export still works.';
    }
  }

  function parseReceipt(text){
    let data;
    try{data=JSON.parse(text);}
    catch{throw Error('Receipt must be valid JSON.');}
    if(data?.format!==format||data.version!==version||Object.keys(data).length!==5)
      throw Error('Invalid receipt fields, format or version.');
    if(data.algorithm!==algorithm)throw Error('Receipt algorithm must be SHA-256.');
    if(typeof data.digest!=='string'||!/^[0-9a-f]{64}$/.test(data.digest))
      throw Error('Receipt digest must be 64 lowercase hexadecimal characters.');
    if(!Number.isSafeInteger(data.byteLength)||data.byteLength<1||data.byteLength>maxReport)
      throw Error('Invalid receipt byte length.');
    return data;
  }

  async function check(){
    const run=++checkRun;
    const report=reportFile.files[0], receipt=receiptFile.files[0];
    function show(message,state='error'){
      if(run!==checkRun)return;
      result.className=state;
      result.textContent=message;
    }
    if(report&&(!report.size||report.size>maxReport))return show('Choose a nonempty export up to 5 MiB.');
    if(receipt&&(!receipt.size||receipt.size>maxReceipt))return show('Choose a nonempty receipt up to 4 KiB.');
    if(!report||!receipt)return show('Select both files to verify.','');
    show('Checking locally…','');
    try{
      const text=await receipt.text();
      if(run!==checkRun)return;
      let proof;
      try{proof=parseReceipt(text);}
      catch(error){return show(error.message);}
      if(proof.byteLength!==report.size)return show('Mismatch · Byte length differs.');
      if(proof.digest!==await sha256(report))return show('Mismatch · SHA-256 digest differs.');
      show('Match · SHA-256 digest and byte length agree.','pass');
    }catch{
      show('Could not read or hash the files. Select them again in a browser with Web Crypto.');
    }
  }

  reset();
  download.addEventListener('click',()=>{
    if(latest)downloadJson(latest,'no-parity-receipt.json');
  });
  for(const input of [reportFile,receiptFile])input.addEventListener('change',check);
  return {capture,reset};
})();

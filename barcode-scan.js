"use strict";
(function(root){
  const panel=document.getElementById("scanner-panel"), video=document.getElementById("scanner-video"), note=document.getElementById("scanner-status");
  let stream=null, epoch=0, timer=null;
  function stop(){
    epoch++;
    if(timer!==null){clearTimeout(timer);timer=null;}
    if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}
    video.pause();video.srcObject=null;panel.hidden=true;
  }
  async function start(input){
    stop();const stamp=epoch;
    panel.hidden=false;note.textContent="Checking camera support…";
    if(!root.isSecureContext||!root.BarcodeDetector||!navigator.mediaDevices?.getUserMedia){
      note.textContent="Camera barcode scanning is not supported in this browser. Type the UPC manually or try Chrome on Android.";
      return;
    }
    try{
      const available=await root.BarcodeDetector.getSupportedFormats();
      if(stamp!==epoch)return;
      const formats=["ean_13","ean_8","upc_a"].filter(f=>available.includes(f));
      if(!formats.length){note.textContent="No supported UPC/EAN formats. Enter the barcode manually.";return;}
      const detector=new root.BarcodeDetector({formats});
      const acquired=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
      if(stamp!==epoch||!input.isConnected){acquired.getTracks().forEach(t=>t.stop());return;}
      stream=acquired;video.srcObject=stream;await video.play();
      if(stamp!==epoch)return;
      note.textContent="Hold the barcode inside the camera view.";
      const deadline=Date.now()+60000;
      async function scan(){
        if(stamp!==epoch)return;
        if(!input.isConnected||Date.now()>deadline){stop();return;}
        try{
          const values=await detector.detect(video);
          if(stamp!==epoch)return;
          const found=values.find(v=>(root.PriceRadarBasket?.gtin||root.PriceRadarGrocery?.canonical)?.(v.rawValue));
          if(found){input.value=found.rawValue;stop();input.dispatchEvent(new Event("input",{bubbles:true}));input.focus();const status=document.getElementById("basket-status")||document.getElementById("planner-scan-status");if(status)status.textContent="Barcode scanned. Check the product and package size.";return;}
          timer=setTimeout(scan,250);
        }catch{if(stamp===epoch){stop();panel.hidden=false;note.textContent="Camera scan failed. Enter the UPC manually.";}}
      }
      scan();
    }catch{if(stamp===epoch){stop();panel.hidden=false;note.textContent="Camera unavailable or permission denied. Enter the UPC manually.";}}
  }
  document.getElementById("scanner-stop").addEventListener("click",stop);
  window.addEventListener("pagehide",stop);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stop();});
  root.PriceRadarScanner={start,stop};
})(window);

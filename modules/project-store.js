(() => {
  "use strict";
  const DATABASE="pixframe-project";
  const VERSION=1;
  let opening;

  function database() {
    if (opening) return opening;
    opening=new Promise((resolve,reject)=>{
      const request=indexedDB.open(DATABASE,VERSION);
      request.onupgradeneeded=()=>{
        const db=request.result;
        db.createObjectStore("projects",{keyPath:"id"});
        db.createObjectStore("media",{keyPath:"id"});
      };
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
      request.onblocked=()=>reject(new Error("工程存储被其他页面占用"));
    });
    return opening;
  }

  async function load() {
    const db=await database();
    return new Promise((resolve,reject)=>{
      const request=db.transaction("projects").objectStore("projects").get("current");
      request.onsuccess=()=>resolve(request.result || null);
      request.onerror=()=>reject(request.error);
    });
  }

  async function getMedia(id) {
    const db=await database();
    return new Promise((resolve,reject)=>{
      const request=db.transaction("media").objectStore("media").get(id);
      request.onsuccess=()=>resolve(request.result?.file || null);
      request.onerror=()=>reject(request.error);
    });
  }

  async function save(project) {
    const db=await database();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(["projects","media"],"readwrite");
      const media=tx.objectStore("media");
      const retained=new Set(project.photos.map(photo=>photo.mediaId).filter(Boolean));
      for (const photo of project.photos) {
        if (!photo.mediaId || !photo.file) continue;
        const request=media.get(photo.mediaId);
        request.onsuccess=()=>{
          if (!request.result) media.put({id:photo.mediaId,file:photo.file});
        };
      }
      tx.objectStore("projects").put({...project,id:"current",photos:project.photos.map(({file,...photo})=>photo)});
      const keys=media.getAllKeys();
      keys.onsuccess=()=>{
        for (const key of keys.result) if (!retained.has(key)) media.delete(key);
      };
      tx.oncomplete=()=>resolve();
      tx.onerror=()=>reject(tx.error || new Error("工程自动保存失败"));
      tx.onabort=()=>reject(tx.error || new Error("工程自动保存失败"));
    });
  }

  window.ProjectStore={load,getMedia,save};
})();

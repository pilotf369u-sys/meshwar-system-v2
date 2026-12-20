(()=>{
  const byId=id=>document.getElementById(id);
  const picker=byId('productImageFile'), grid=byId('imagePreviewContainer');
  const viewer=byId('vendorPhotoViewer'), large=viewer.querySelector('img');
  let items=[], owner='', chosen=false;
  function zoom(src){
    large.src=src;
    viewer.showModal();
  }
  viewer.onclick=e=>{if(e.target!==large)viewer.close()};
  viewer.onclose=()=>large.removeAttribute('src');
  document.addEventListener('click',e=>{
    if(e.target.matches('#productsBody .vendor-inventory-product img'))zoom(e.target.src);
  });
  function button(label,action){
    const b=document.createElement('button');
    b.type='button';
    b.textContent=label;
    b.onclick=action;
    return b;
  }
  // Keep native upload consumers in sync, including when a new cover moves to first.
  function syncPicker(){
    const files=items.filter(item=>item.file).map(item=>item.file);
    if(!files.length){picker.value='';return}
    try{
      const transfer=new DataTransfer();
      files.forEach(file=>transfer.items.add(file));
      picker.files=transfer.files;
    }catch{
      // Older WebViews still upload using the gallery snapshot.
    }
  }
  function render(){
    syncPicker();
    grid.replaceChildren();
    items.forEach((item,index)=>{
      const cell=document.createElement('div');
      const open=button('',()=>zoom(item.src));
      const img=new Image();
      img.src=item.src;
      img.alt='تكبير الصورة '+(index+1);
      open.append(img);
      const main=button(index?'اجعلها الرئيسية':'✓ الرئيسية',()=>{
        items.splice(index,1);
        items.unshift(item);
        chosen=true;
        render();
      });
      main.disabled=!index;
      cell.append(open,main);
      if(item.file)cell.append(button('إزالة',()=>{
        URL.revokeObjectURL(item.src);
        items.splice(index,1);
        if(!index)chosen=false;
        render();
      }));
      grid.append(cell);
    });
  }
  function optionsOf(raw){
    try{return (typeof raw==="string"?JSON.parse(raw):raw)||{}}catch{return {}}
  }
  function reset(product){
    const options=optionsOf(product?.options);
    if(viewer.open)viewer.close();
    items.forEach(i=>{if(i.file)URL.revokeObjectURL(i.src)});
    picker.value='';
    owner=String(product?.id??'');
    chosen=false;
    const urls=[product?.image_url,...[options.images,options.image_urls,options.gallery,product?.images,product?.image_urls].filter(Array.isArray).flat()];
    items=[...new Set(urls.map(x=>String(x||'').trim()).filter(Boolean))].map(src=>({src}));
    render();
  }
  picker.onchange=()=>{
    for(const file of picker.files){
      if(items.some(i=>i.file?.name===file.name&&i.file.size===file.size&&i.file.lastModified===file.lastModified))continue;
      items.push({file,src:URL.createObjectURL(file)});
    }
    render();
  };
  function verify(saved,cover,images){
    const urls=optionsOf(saved?.options).images;
    if(saved?.image_url!==cover||!Array.isArray(urls)||images.some(url=>!urls.includes(url))){
      throw Error('لم يؤكد الخادم حفظ صور المنتج. أبقينا اختيارك للمراجعة.');
    }
  }
  function snapshot(id){
    if(String(id)!==owner)throw Error('أعد فتح المنتج للتحقق من صوره.');
    return {files:items.filter(i=>i.file).map(i=>i.file),primary:chosen&&!items[0]?.file?items[0]?.src:null,newMain:!!items[0]?.file};
  }
  // The stock editor can intercept the add button before openProductModal.
  document.addEventListener("click",e=>{if(e.target.closest?.('#addNewProductBtn,button[onclick="openProductModal()"]'))reset()},true);
  window.vendorGallery={reset,snapshot,optionsOf,verify};
})();

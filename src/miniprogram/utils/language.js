const words = {
 en:{catalogue:'Catalogue',selection:'Selection',custom:'Custom',eyebrow:'THE PATTERN COLLECTION',headline:'Patterns, made yours.',lead:'Choose a favourite. Make it your own.',search:'Pattern number or name',all:'All models',series:'Series',empty:'No matching patterns',more:'Load more patterns',selected:'selected capacities',choose:'Choose capacity',packing:'Packing per carton',preview:'Tap image to enlarge',back:'Back to catalogue',basketEmpty:'Your selection is empty',basketHint:'Choose a capacity on a pattern to save it here.',copy:'Copy selection',remove:'Remove',saved:'Saved',copied:'Copied',customTitle:'Your pattern. Our craft.',customLead:'Choose from our collection, or bring your artwork, colours and branding.',contact:'Contact Jackie Lee',contactHint:'Open the contact card and scan the QR code with another device.',card:'View contact card',note:'Selection reference only. No order has been placed.',patterns:'patterns',missing:'This pattern is unavailable',imageError:'Image unavailable · tap to retry'},
 zh:{catalogue:'花色目录',selection:'选款清单',custom:'来图定制',eyebrow:'HOBBY LOBBY · 花色珍藏',headline:'花色，由你定义。',lead:'选择喜爱的花色，也可以定制专属图案。',search:'输入编号数字或花色名称',all:'全部型号',series:'花色系列',empty:'没有找到匹配的花色',more:'加载更多花色',selected:'项容量已选',choose:'选择容量',packing:'每箱装量',preview:'点击图片查看高清大图',back:'返回花色目录',basketEmpty:'还没有选择花色',basketHint:'在商品中选择容量，即可保存到清单。',copy:'复制选款清单',remove:'移除',saved:'已保存',copied:'已复制',customTitle:'你的花色，我们来实现。',customLead:'可以选择现有花色，也支持来图、配色和品牌定制。',contact:'联系 Jackie Lee',contactHint:'打开联系名片，可使用另一台设备扫码添加。',card:'查看高清联系名片',note:'此清单为选款参考，尚未提交订单。',patterns:'款花色',missing:'该商品暂不可用',imageError:'图片暂不可用 · 点击重试'}
};
function current() { try { return wx.getStorageSync('hobby-mini-language')==='zh'?'zh':'en'; }catch(e){return 'en';} }
words.en.photoResourceError = 'Could not load a product photo. Please retry or update the preview';
words.zh.photoResourceError = '商品照片未能加载，请重试或更新预览版本';
Object.assign(words.en,{retryingPhoto:'Retrying',photoErrorStages:{download:'Photo download failed',read:'Photo could not be read',format:'Photo file is incomplete',package:'Photo package could not load',manifest:'Photo data is missing'},photoErrorNetwork:'The download did not finish. Please switch networks and export again.',photoErrorDomain:'Check the downloadFile domain in the mini program settings.',photoErrorRead:'Please export again, or close and reopen the mini program.',photoErrorFormat:'Please export again. If it still fails, send us this error message.',photoErrorVersion:'Please update the mini program and try again.',photoErrorAttempts:'Download attempts: ',photoErrorDetail:'Details: '});
Object.assign(words.zh,{retryingPhoto:'重试',photoErrorStages:{download:'照片下载失败',read:'照片读取失败',format:'照片文件不完整',package:'照片资源加载失败',manifest:'照片数据缺失'},photoErrorNetwork:'照片未能下载完成，请切换网络后重新导出。',photoErrorDomain:'请在小程序后台核对 downloadFile 合法域名。',photoErrorRead:'请重新导出，或退出后重新进入小程序。',photoErrorFormat:'请重新导出；若仍失败，请把此提示发给我们。',photoErrorVersion:'请更新小程序版本后重试。',photoErrorAttempts:'已尝试下载次数：',photoErrorDetail:'详情：'});
function exportPhotoError(error,lang) {
  const t=words[lang==='zh'?'zh':'en'],detail=String(error.detail||'').slice(0,180);
  const hint=/not in domain list|domain.*not.*configured|合法域名/i.test(detail)?t.photoErrorDomain
    :error.stage==='format'?t.photoErrorFormat:error.stage==='read'?t.photoErrorRead
    :['package','manifest'].includes(error.stage)?t.photoErrorVersion:t.photoErrorNetwork;
  return [(t.photoErrorStages[error.stage]||t.photoResourceError)+' · '+error.message,hint,
    error.attempts?t.photoErrorAttempts+error.attempts:'',detail?t.photoErrorDetail+detail:''].filter(Boolean).join('\n');
}
Object.assign(words.en,{export:'Export selection (Excel)',exporting:'Preparing export',quantity:'Quantity (pcs)',exportError:'Export failed',retryExport:'Please check your network and try again.',exportReady:'Excel file ready',openError:'The file is saved. Tap export to open it again.',quantityError:'Enter a whole number from 1 to 999999',imageError:'Could not load product photo',canvasError:'Could not prepare photos',exportHint:'Photo · Item No. · Quantity (pcs)',openFile:'Open Excel file'});
Object.assign(words.zh,{export:'导出选款表（Excel）',exporting:'正在生成选款表',quantity:'数量（只）',exportError:'导出失败',retryExport:'请检查网络后重试。',exportReady:'Excel 已生成',openError:'文件已保存，点击导出可重新打开。',quantityError:'请输入 1 至 999999 的整数',imageError:'商品照片加载失败',canvasError:'无法准备商品照片',exportHint:'照片 · 货号 · 数量（只）',openFile:'打开 Excel 文件'});
function setup(page) { const lang=current(); page.setData({lang,t:words[lang]}); ['catalogue','selection'].forEach((key,index)=>wx.setTabBarItem({index,text:words[lang][key]})); }
Object.assign(words.en,{quantity:'Quantity (cartons)',carton:'carton',pcs:'pcs',totalPieces:'Total pcs',exportHint:'Photo · Item No. · Capacity · Packing · Cartons'});
Object.assign(words.zh,{quantity:'数量（件）',carton:'件',pcs:'只',totalPieces:'合计只数',exportHint:'照片 · 货号 · 容量 · 装箱量 · 数量（件）'});
Object.assign(words.en,{exportPdf:'Export full selection (PDF)',openPdf:'Open full selection',exportExcel:'Export Excel (editable)',exportReady:'Selection file ready'});
Object.assign(words.zh,{exportPdf:'导出完整选款单（PDF）',openPdf:'查看完整选款单',exportExcel:'导出 Excel（可编辑）',exportReady:'选款单已生成'});
Object.assign(words.en, {
  clearSelection: 'Clear all',
  clearSelectionConfirm: 'Remove all items from your selection?',
  clearSelectionAction: 'Clear',
  clearSelectionCancel: 'Cancel',
  selectionCleared: 'Selection cleared',
  clearSelectionError: 'Could not clear the selection. Try again.'
});
Object.assign(words.zh, {
  clearSelection: '一键清空',
  clearSelectionConfirm: '确定移除清单里的全部选款吗？',
  clearSelectionAction: '清空',
  clearSelectionCancel: '取消',
  selectionCleared: '清单已清空',
  clearSelectionError: '清空失败，请重试'
});
function toggle(page) { const lang=current()==='en'?'zh':'en'; try{wx.setStorageSync('hobby-mini-language',lang);}catch(e){wx.showToast({title:'Could not save / 保存失败',icon:'none'});return;} setup(page); }
module.exports={current,setup,toggle,exportPhotoError};

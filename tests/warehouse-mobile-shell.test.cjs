const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/app/layout/AppLayout.tsx'),'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX},
}).outputText;

for(const route of ['inventory','users','retailers','products','warehouse-outbound','warehouse-inbound','warehouse-transfers','warehouse-factory-requests','warehouse-receipts','warehouse-issues','warehouse-trace']){
  test(`${route} keeps the phone menu available and closes it after navigation or Escape`,()=>{
    let open='';
    const mocks={
      react:{useState:()=>[open,value=>{open=value;}]},
      '@/shared/router/compat':{useLocation:()=>({pathname:`/${route}/document`,search:''})},
      './useListContextRestoration':{useListContextRestoration:()=>({current:null})},
      './Sidebar':{Sidebar:'sidebar'},'./Topbar':{Topbar:'topbar'},
    };
    const mod={exports:{}};
    new Function('require','module','exports',code)(name=>Object.hasOwn(mocks,name)?mocks[name]:require(name),mod,mod.exports);
    const render=()=>mod.exports.AppLayout({children:'warehouse work'});
    const topbar=tree=>tree.props.children[1].props.children[0];
    const tree=render();
    assert.match(tree.props.className,/app-shell-report/);
    assert.equal(topbar(tree).props.reportMenu.open,false);
    topbar(tree).props.reportMenu.toggle();
    assert.equal(topbar(render()).props.reportMenu.open,true);
    render().props.onKeyDown({key:'Escape'});
    assert.equal(topbar(render()).props.reportMenu.open,false);
    topbar(render()).props.reportMenu.toggle();
    render().props.children[0].props.onNavigate();
    assert.equal(topbar(render()).props.reportMenu.open,false);
  });
}

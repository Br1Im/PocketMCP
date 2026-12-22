import {tools,requestCommand} from './windows.mjs';

export async function invoke({method,params,id},response) {
  const reply = result => JSON.stringify({jsonrpc:'2.0',id,result});
  if (method === 'initialize') {
    const versions = ['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
    return reply({
      protocolVersion:versions.includes(params?.protocolVersion)?params.protocolVersion:versions[0],
      capabilities:{tools:{}},serverInfo:{name:'Pocket MCP',version:'1.4.0'}
    });
  }
  if (method === 'ping') return reply({});
  if (method === 'tools/list') return reply({tools});
  if (method === 'tools/call') {
    const controller = new AbortController();
    const abort = () => controller.abort();
    response.once('close',abort);
    try {
      const text = await requestCommand(params,controller.signal);
      return reply({content:[{type:'text',text}],isError:false});
    } catch {
      return reply({content:[{type:'text',text:'Declined, invalid, timed out or failed. Do not retry automatically.'}],isError:true});
    } finally { response.off('close',abort); }
  }
  return JSON.stringify({jsonrpc:'2.0',id,error:{code:-32601,message:'Method not found'}});
}

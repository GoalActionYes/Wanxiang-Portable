using System;
using System.IO;
using Windows.Data.Pdf;
using Windows.Storage;
using Windows.Storage.Streams;
class PdfPages {
 [MTAThread]
 static int Main(string[] args){
 try{
  var f=StorageFile.GetFileFromPathAsync(args[0]).AsTask().GetAwaiter().GetResult();
  var doc=PdfDocument.LoadFromFileAsync(f).AsTask().GetAwaiter().GetResult();
  Console.WriteLine(doc.PageCount);
  if(args.Length>1)return 0;
  string line;
  while((line=Console.ReadLine())!=null){
   try{
    string[] cols=line.Split(' ');
    using(var page=doc.GetPage(uint.Parse(cols[0])))
    using(var output=new InMemoryRandomAccessStream()){
     var config=new PdfPageRenderOptions();
     double w=Math.Max(1,page.Size.Width), h=Math.Max(1,page.Size.Height);
     double scale=Math.Min(Math.Min(7800/w,7800/h),Math.Min(4,Math.Max(0.1,Double.Parse(cols[1])/w)));
     config.DestinationWidth=(uint)Math.Max(1,w*scale);
     config.DestinationHeight=(uint)Math.Max(1,h*scale);
     page.RenderToStreamAsync(output,config).AsTask().GetAwaiter().GetResult();
     output.Seek(0);
     using(var reader=new DataReader(output.GetInputStreamAt(0))){
      var len=reader.LoadAsync((uint)output.Size).AsTask().GetAwaiter().GetResult();
      if(len>100000000)throw new IOException();
      var bytes=new byte[(int)len];reader.ReadBytes(bytes);
      Console.WriteLine(Convert.ToBase64String(bytes));
     }
    }
   }catch{Console.WriteLine("ERROR");}
  }
  return 0;
 }catch(Exception e){Console.Error.WriteLine(e.GetType().Name);return 1;}
 }
}

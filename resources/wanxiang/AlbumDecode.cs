using System;
using System.IO;
using System.Windows.Media.Imaging;
class AlbumDecode {
 [STAThread] static int Main(string[] args) {
  try{
   using(var stream=new FileStream(args[0], FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)){
    var b=new BitmapImage();
    b.BeginInit(); b.StreamSource=stream; b.CacheOption=BitmapCacheOption.OnLoad;
    b.DecodePixelWidth=int.Parse(args[1]); b.EndInit();b.Freeze();
    var enc=new JpegBitmapEncoder();enc.QualityLevel=92;enc.Frames.Add(BitmapFrame.Create(b));
    using(var buff=new MemoryStream()){enc.Save(buff);buff.WriteTo(Console.OpenStandardOutput());}
   }
   return 0;
  }catch(Exception e){Console.Error.WriteLine(e.GetType().Name);return 1;}
 }
}
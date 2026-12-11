package app.cortexplus.mobile;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/** Küçük ana ekran widget'ı (L-6): sınava kalan gün ve seri. Veri `CortexWidgetData`, çizim `CortexWidgetView`. */
public class CortexWidgetSmall extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        CortexWidgetView.update(context, manager, ids, false);
    }
}

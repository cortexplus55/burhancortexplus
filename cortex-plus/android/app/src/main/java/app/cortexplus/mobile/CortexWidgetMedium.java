package app.cortexplus.mobile;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/** Orta ana ekran widget'ı (L-6): sınava kalan gün, seri, sıradaki adım ve haftanın noktaları. */
public class CortexWidgetMedium extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        CortexWidgetView.update(context, manager, ids, true);
    }
}
